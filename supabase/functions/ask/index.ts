  // POST /functions/v1/ask  -- the dashboard chat (and the eval script).
  //
  // Request:  { question: string, history?: { role: 'user'|'model', text: string }[] }
  //           with the signed-in user's token in "Authorization: Bearer <jwt>"
  // Response: { answer, outcome, toolCalls, latencyMs, tokensIn, tokensOut, language, logId }
  //
  // Flow: check the token -> run the shared AI loop AS THAT USER (RLS applies)
  //       -> log one ai_logs row -> reply.
import { corsHeaders, json } from '../_shared/cors.ts'
import { bearerToken, serviceClient, userClient, whoIs } from '../_shared/auth.ts'
import { askClassPulse, type HistoryTurn } from '../_shared/gemini.ts'
import { detectLanguage } from '../_shared/lang.ts'
import { writeLog } from '../_shared/log.ts'

const MAX_QUESTION = 1000
const MAX_HISTORY = 6

function parseBody(body: unknown): { question: string; history: HistoryTurn[]; channel: 'web' | 'eval' } | string {
  if (typeof body !== 'object' || body === null) return 'Body must be a JSON object'
  const b = body as Record<string, unknown>
  const question = typeof b.question === 'string' ? b.question.trim() : ''
  if (!question) return 'question is required'
  if (question.length > MAX_QUESTION) return `question must be at most ${MAX_QUESTION} characters`

  const history: HistoryTurn[] = Array.isArray(b.history)
    ? b.history
        .filter((t): t is HistoryTurn =>
          typeof t === 'object' && t !== null &&
          ((t as HistoryTurn).role === 'user' || (t as HistoryTurn).role === 'model') &&
          typeof (t as HistoryTurn).text === 'string')
        .slice(-MAX_HISTORY)
        .map((t) => ({ role: t.role, text: t.text.slice(0, 2000) }))
    : []

  return { question, history, channel: b.channel === 'eval' ? 'eval' : 'web' }
}

Deno.serve(async (req) => {
  // Browser pre-flight check: must answer before anything else.
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)

  // 1. Who is asking? The token is verified here (function deployed with --no-verify-jwt).
  const jwt = bearerToken(req)
  if (!jwt) return json({ error: 'Not signed in' }, 401)
  const db = userClient(jwt)
  const who = await whoIs(db, jwt)
  if (!who) return json({ error: 'Session expired. Please sign in again.' }, 401)

  // 2. What are they asking?
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return json({ error: 'Body must be valid JSON' }, 400)
  }
  const input = parseBody(raw)
  if (typeof input === 'string') return json({ error: input }, 400)

  // 3. Answer, as that user.
  const language = detectLanguage(input.question, who.language)
  const started = performance.now()
  const result = await askClassPulse({
    question: input.question,
    history: input.history,
    lang: language,
    channel: input.channel,
    db,
  })
  const latencyMs = Math.round(performance.now() - started)

  // 4. Log (service client: users cannot write ai_logs). Never blocks the reply.
  const logId = await writeLog(serviceClient(), {
    channel: input.channel,
    userId: who.userId,
    question: input.question,
    language,
    toolCalls: result.toolCalls,
    latencyMs,
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
    outcome: result.outcome,
  })

  return json({
    answer: result.answer,
    outcome: result.outcome,
    toolCalls: result.toolCalls,
    latencyMs,
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
    language,
    logId,
  })
})