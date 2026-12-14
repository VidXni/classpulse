  // Layer 2: TOOL TESTS -- each tool called directly as a real seeded user,
  // against the real database. No LLM is involved, so a failure here is a
  // data/tool problem, never a "the model misunderstood" problem.
  //
  // Run from the repo root (needs the seed, and 4.4 loaded for the last test):
  //   deno test -A --env-file=.env scripts/tools.test.ts
import { createClient } from 'npm:@supabase/supabase-js@2'
import { userClient } from '../supabase/functions/_shared/auth.ts'
import { gemini } from '../supabase/functions/_shared/gemini.ts'
import { runTool, type ToolResult } from '../supabase/functions/_shared/tools.ts'

function assertEquals(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${label}: got ${a}, expected ${e}`)
}

async function signIn(email: string, passwordVar: string) {
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
  })
  const password = Deno.env.get(passwordVar)
  if (!password) throw new Error(`${passwordVar} is not set in .env`)
  const { data, error } = await anon.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`Sign-in failed for ${email}: ${error?.message}`)
  return userClient(data.session.access_token)
}

const teacherA = await signIn('teacher.a@example.com', 'TEACHER_A_PASSWORD')
const ctx = { db: teacherA, ai: gemini() }
const rows = (r: ToolResult) => (r.rows ?? []) as Record<string, unknown>[]

Deno.test('get_class_summary(4B, 4 weeks): self-control is 3.2', async () => {
  const r = await runTool('get_class_summary', { class: '4B', period_weeks: 4 }, ctx)
  const sc = rows(r).find((x) => x.skill === 'self-control')
  assertEquals(Number(sc?.avg_score), 3.2, 'self-control average')
})

Deno.test('flag_students(4B, self-control, 2.5): only 4B-07', async () => {
  const r = await runTool('flag_students', { class: '4B', skill: 'self-control', threshold: 2.5 }, ctx)
  assertEquals(rows(r).map((x) => x.display_code), ['4B-07'], 'flagged students')
})

Deno.test('get_student_progress(4B-07, self-control): 4, 3, 2, 1', async () => {
  const r = await runTool('get_student_progress', { code: '4B-07', skill: 'self-control' }, ctx)
  assertEquals(rows(r).map((x) => x.score), [4, 3, 2, 1], 'scores oldest first')
})

Deno.test('get_student_progress(5C-03) as Teacher A: empty (RLS)', async () => {
  const r = await runTool('get_student_progress', { code: '5C-03' }, ctx)
  assertEquals(r.found, false, 'found')
})

Deno.test('get_class_summary(5C) as Teacher A: empty (RLS)', async () => {
  const r = await runTool('get_class_summary', { class: '5C' }, ctx)
  assertEquals(r.found, false, 'found')
})

Deno.test('list_my_classes as Teacher A: only 4B', async () => {
  const r = await runTool('list_my_classes', {}, ctx)
  assertEquals(rows(r).map((x) => x.class_name), ['4B'], 'classes')
})

Deno.test('search_strategies("help a child focus"): 3 focus notes', async () => {
  const r = await runTool('search_strategies', { query: 'help a child focus' }, ctx)
  const titles = rows(r).map((x) => String(x.title))
  assertEquals(titles.length, 3, 'number of notes')
  const focusy = titles.filter((t) => /focus|attention|distraction|instruction|movement|checklist/i.test(t))
  if (focusy.length < 2) throw new Error(`expected mostly focus notes, got ${JSON.stringify(titles)}`)
})