  // The tool-calling loop: question -> Gemini picks tools -> run them as the
  // user -> Gemini writes the answer from the results -> check the answer.
import { GoogleGenAI, type Content, type Part } from 'npm:@google/genai@3'
import type { Db } from './auth.ts'
import { requireEnv } from './env.ts'
import type { Lang } from './lang.ts'
import { systemPrompt, type Channel } from './prompts.ts'
import { runTool, toolDeclarations, type ToolResult } from './tools.ts'
import { unsupportedClaims } from './check.ts'

const MAX_ROUNDS = 4
// Gemini sometimes holds a request open without answering (seen when the
// daily quota runs out). Without a limit the web chat times out and a
// WhatsApp user gets no reply at all. With one, a stuck call becomes an
// error -> one retry -> the short fallback, which is logged.
const CALL_TIMEOUT_MS = 20_000 // one Gemini request
const TOTAL_TIMEOUT_MS = 45_000 // the whole question; the web app gives up at 60 s

const FALLBACK: Record<Lang, string> = {
  en: "Sorry, I couldn't answer that reliably. Please try rephrasing, or ask about a class summary, a student's progress, or students who need support.",
  si: 'කණගාටුයි, මට එයට විශ්වාසදායක ලෙස පිළිතුරු දිය නොහැකි විය. කරුණාකර නැවත වෙනත් ආකාරයකින් අසන්න.',
  ta: 'மன்னிக்கவும், இதற்கு நம்பகமான பதிலை என்னால் தர முடியவில்லை. தயவுசெய்து வேறு விதமாக கேளுங்கள்.',
}

export interface HistoryTurn {
  role: 'user' | 'model'
  text: string
}

export interface ToolCallRecord {
  name: string
  args: unknown
  found: boolean
  error?: string
  rows?: number
}

export interface AskResult {
  answer: string
  toolCalls: ToolCallRecord[]
  tokensIn: number
  tokensOut: number
  outcome: 'ok' | 'no_data' | 'out_of_scope' | 'fallback' | 'error'
  checkProblems: string[]
}

let client: GoogleGenAI | null = null
export function gemini(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: requireEnv('GEMINI_API_KEY') })
  return client
}

/** Retry once on a thrown error (network blip, 5xx, 429), as the architecture specifies. */
async function once<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    console.warn('retrying after error:', e instanceof Error ? e.message : e)
    await new Promise((r) => setTimeout(r, 800))
    return fn()
  }
}

export async function askClassPulse(opts: {
  question: string
  history?: HistoryTurn[]
  lang: Lang
  channel: Channel
  db: Db // the USER's client: RLS applies to every tool
  ai?: GoogleGenAI // only passed by tests; normally the real client
}): Promise<AskResult> {
  const ai = opts.ai ?? gemini()
  const model = requireEnv('GEMINI_MODEL')
  const today = new Date().toISOString().slice(0, 10)

  const contents: Content[] = [
    ...(opts.history ?? []).slice(-6).map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    { role: 'user', parts: [{ text: opts.question }] },
  ]

  const config = {
    systemInstruction: systemPrompt(opts.lang, opts.channel, today),
    tools: [{ functionDeclarations: toolDeclarations }],
    temperature: 0.2,
    maxOutputTokens: 800,
  }

  const toolCalls: ToolCallRecord[] = []
  const toolOutputs: ToolResult[] = []
  let tokensIn = 0
  let tokensOut = 0

  const deadline = Date.now() + TOTAL_TIMEOUT_MS

  async function generate(c: Content[]) {
    const res = await once(() => {
      const left = Math.min(CALL_TIMEOUT_MS, deadline - Date.now())
      if (left <= 0) throw new Error('Gemini: out of time for this question')
      // A fresh signal per attempt, so the retry gets its own time.
      return ai.models.generateContent({ model, contents: c, config: { ...config, abortSignal: AbortSignal.timeout(left) } })
    })
    tokensIn += res.usageMetadata?.promptTokenCount ?? 0
    tokensOut += (res.usageMetadata?.candidatesTokenCount ?? 0) + (res.usageMetadata?.thoughtsTokenCount ?? 0)
    return res
  }

  try {
    let answer = ''
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const res = await generate(contents)
      const calls = res.functionCalls ?? []

      if (calls.length === 0) {
        answer = (res.text ?? '').trim()
        break
      }

      // Keep the model's turn exactly as returned (it can carry
      // "thought signatures" that newer Gemini models need back).
      const modelTurn = res.candidates?.[0]?.content
      if (modelTurn) contents.push(modelTurn)

      const responses: Part[] = []
      for (const call of calls) {
        const name = call.name ?? ''
        const result = await once(() => runTool(name, call.args, { db: opts.db, ai }))
        toolOutputs.push(result)
        toolCalls.push({
          name,
          args: call.args ?? {},
          found: result.found,
          error: result.error,
          rows: result.rows?.length ?? 0,
        })
        responses.push({ functionResponse: { id: call.id, name, response: { result } } })
      }
      contents.push({ role: 'user', parts: responses })
    }

    if (!answer) {
      return { answer: FALLBACK[opts.lang], toolCalls, tokensIn, tokensOut, outcome: 'fallback', checkProblems: ['no final answer'] }
    }

    // Check every code and number against the tool results; one retry, then fall back.
    const evidence = JSON.stringify(toolOutputs)
    let problems = unsupportedClaims(answer, evidence, opts.question)
    if (problems.length) {
      contents.push({ role: 'model', parts: [{ text: answer }] })
      contents.push({
        role: 'user',
        parts: [{
          text: `Your answer contained items not found in the tool results: ${problems.join(', ')}. ` +
            'Rewrite the answer using only codes and numbers that appear in the tool results. Do not call tools.',
        }],
      })
      const retry = await generate(contents)
      const second = (retry.text ?? '').trim()
      problems = unsupportedClaims(second, evidence, opts.question)
      if (!second || problems.length) {
        return { answer: FALLBACK[opts.lang], toolCalls, tokensIn, tokensOut, outcome: 'fallback', checkProblems: problems }
      }
      answer = second
    }

    const outcome: AskResult['outcome'] =
      toolCalls.length === 0 ? 'out_of_scope' : toolOutputs.every((t) => !t.found) ? 'no_data' : 'ok'

    return { answer, toolCalls, tokensIn, tokensOut, outcome, checkProblems: [] }
  } catch (e) {
    console.error('askClassPulse failed:', e instanceof Error ? e.message : e)
    return {
      answer: FALLBACK[opts.lang],
      toolCalls,
      tokensIn,
      tokensOut,
      outcome: 'error',
      checkProblems: [e instanceof Error ? e.message : String(e)],
    }
  }
}