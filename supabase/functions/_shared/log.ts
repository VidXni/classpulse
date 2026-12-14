  // One ai_logs row per question: the raw material for the latency, cost and
  // accuracy numbers on Day 6. Written with the service client because normal
  // users cannot write ai_logs. Never stores raw phone numbers.
import type { Db } from './auth.ts'

export interface LogEntry {
  channel: 'web' | 'whatsapp' | 'eval'
  userId: string | null
  question: string
  language: string
  toolCalls: unknown[]
  latencyMs: number
  tokensIn: number
  tokensOut: number
  outcome: 'ok' | 'no_data' | 'out_of_scope' | 'fallback' | 'error'
}

/** Returns the new log id (the eval script uses it), or null if logging failed. Never throws. */
export async function writeLog(service: Db, e: LogEntry): Promise<string | null> {
  const { data, error } = await service
    .from('ai_logs')
    .insert({
      channel: e.channel,
      user_id: e.userId,
      question: e.question.slice(0, 2000),
      language: e.language,
      tool_calls: e.toolCalls,
      latency_ms: e.latencyMs,
      tokens_in: e.tokensIn,
      tokens_out: e.tokensOut,
      outcome: e.outcome,
    })
    .select('id')
    .single()
  if (error) {
    console.error('ai_logs insert failed:', error.message)
    return null
  }
  return data.id as string
}