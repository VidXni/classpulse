  // Try the real AI loop from your laptop -- real Gemini, real database,
  // signed in as a real seeded user, so RLS applies exactly as in production.
  // No Docker and no deploy needed.
  //
  // Run from the repo root:
  //   deno run -A --env-file=.env scripts/try-ask.ts teacher.a@example.com TEACHER_A_PASSWORD "How is 4B doing in self-control?"
  //
  // Needs in .env: SUPABASE_URL, SUPABASE_ANON_KEY (publishable key), SUPABASE_SERVICE_ROLE_KEY,
  //                GEMINI_API_KEY, GEMINI_MODEL, GEMINI_EMBED_MODEL, and the password variable you name.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { userClient, serviceClient } from '../supabase/functions/_shared/auth.ts'
import { askClassPulse } from '../supabase/functions/_shared/gemini.ts'
import { detectLanguage } from '../supabase/functions/_shared/lang.ts'
import { writeLog } from '../supabase/functions/_shared/log.ts'

const [email, passwordVar, ...rest] = Deno.args
const question = rest.join(' ')
if (!email || !passwordVar || !question) {
  console.error('Usage: deno run -A --env-file=.env scripts/try-ask.ts <email> <PASSWORD_VAR_NAME> "<question>"')
  Deno.exit(1)
}

const password = Deno.env.get(passwordVar)
if (!password) throw new Error(`${passwordVar} is not set in .env`)

// 1. Sign in like the web app does, to get that user's token.
const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
  auth: { persistSession: false },
})
const { data: auth, error } = await anon.auth.signInWithPassword({ email, password })
if (error || !auth.session) throw new Error(`Sign-in failed: ${error?.message}`)
const jwt = auth.session.access_token

// 2. Ask, as that user.
const db = userClient(jwt)
const { data: profile } = await db.from('profiles').select('preferred_language').eq('id', auth.user.id).maybeSingle()
const lang = detectLanguage(question, profile?.preferred_language ?? 'en')

const started = performance.now()
const result = await askClassPulse({ question, lang, channel: 'eval', db })
const latencyMs = Math.round(performance.now() - started)

// 3. Log it like the real function will, then show everything.
const logId = await writeLog(serviceClient(), {
  channel: 'eval',
  userId: auth.user.id,
  question,
  language: lang,
  toolCalls: result.toolCalls,
  latencyMs,
  tokensIn: result.tokensIn,
  tokensOut: result.tokensOut,
  outcome: result.outcome,
})

console.log(`\nAs ${email} (${lang}) asked: ${question}`)
console.log('\nTools called:')
for (const t of result.toolCalls) console.log(`  ${t.name} ${JSON.stringify(t.args)} -> ${t.found ? `${t.rows} rows` : `no data${t.error ? ` (${t.error})` : ''}`}`)
if (!result.toolCalls.length) console.log('  (none)')
console.log(`\nAnswer:\n${result.answer}`)
console.log(`\nOutcome: ${result.outcome} | ${latencyMs} ms | tokens in ${result.tokensIn}, out ${result.tokensOut} | log ${logId ?? 'not written'}`)
if (result.checkProblems.length) console.log(`Check problems: ${result.checkProblems.join(', ')}`)