// All database reads for the web app, in one typed place.
// Pages call these functions, never `supabase` directly, so:
//  - every query is written once and reused,
//  - errors are handled the same way everywhere,
//  - the tool functions the AI uses (class_summary, ...) are the same
//    ones the charts use, so chat and dashboard never disagree.
// No access checks here: RLS in the database decides what comes back.
import { supabase } from './supabase'
import type { Database } from './database.types'

type Fn<N extends keyof Database['public']['Functions']> =
  Database['public']['Functions'][N]['Returns']

export type Profile = Database['public']['Tables']['profiles']['Row']
export type ClassRow = Database['public']['Tables']['classes']['Row']
export type MyClass = Fn<'list_my_classes'>[number]
export type SkillSummary = Fn<'class_summary'>[number]
export type ProgressPoint = Fn<'student_progress'>[number]
export type FlaggedStudent = Fn<'flag_students'>[number]

// Turn Supabase's { data, error } into "return data or throw".
function unwrap<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data as NonNullable<T>
}

// ---------- the signed-in user ----------

/** The signed-in user's profile (role, school, language), or null if signed out. */
export async function getMyProfile(): Promise<Profile | null> {
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return null
  const res = await supabase.from('profiles').select('*').eq('id', auth.user.id).maybeSingle()
  return unwrap(res, 'getMyProfile') ?? null
}

// ---------- classes ----------

/** Classes this user can see: a teacher's own, a leader's whole school, or all for admin. */
export async function listMyClasses(): Promise<MyClass[]> {
  return unwrap(await supabase.rpc('list_my_classes'), 'listMyClasses')
}

/** One class, or null if it does not exist OR the user may not see it (RLS). */
export async function getClass(classId: string): Promise<ClassRow | null> {
  const res = await supabase.from('classes').select('*').eq('id', classId).maybeSingle()
  return unwrap(res, 'getClass') ?? null
}

/** Students of a class, by code (4B-01, 4B-02, ...). */
export async function getStudents(classId: string) {
  const res = await supabase
    .from('students')
    .select('id, display_code')
    .eq('class_id', classId)
    .order('display_code')
  return unwrap(res, 'getStudents')
}

/** Every observation in a class over the last `weeks` weeks, with the student's code. */
export async function getObservations(classId: string, weeks = 4) {
  const since = new Date(Date.now() - weeks * 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const res = await supabase
    .from('observations')
    .select('skill, score, noted_on, students!inner(display_code, class_id)')
    .eq('students.class_id', classId)
    .gt('noted_on', since)
    .order('noted_on')
  return unwrap(res, 'getObservations')
}

// ---------- the AI tool functions (also used by the charts) ----------

/** Per-skill average and trend for a class, e.g. ('4B', 4). */
export async function getClassSummary(className: string, weeks = 4): Promise<SkillSummary[]> {
  return unwrap(
    await supabase.rpc('class_summary', { p_class: className, p_weeks: weeks }),
    'getClassSummary',
  )
}

/** One student's scores over time, optionally for a single skill. */
export async function getStudentProgress(code: string, skill?: string, weeks = 8): Promise<ProgressPoint[]> {
  return unwrap(
    await supabase.rpc('student_progress', { p_code: code, p_skill: skill, p_weeks: weeks }),
    'getStudentProgress',
  )
}

/** Students whose recent average in a skill is below the threshold. */
export async function flagStudents(
  className: string,
  skill: string,
  threshold = 2.5,
  recentWeeks = 2,
): Promise<FlaggedStudent[]> {
  return unwrap(
    await supabase.rpc('flag_students', {
      p_class: className,
      p_skill: skill,
      p_threshold: threshold,
      p_recent_weeks: recentWeeks,
    }),
    'flagStudents',
  )
}

// ---------- the AI assistant ----------

export interface ChatTurn {
  role: 'user' | 'model'
  text: string
}

export interface AskResponse {
  answer: string
  outcome: 'ok' | 'no_data' | 'out_of_scope' | 'fallback' | 'error'
  toolCalls: { name: string; args: unknown; found: boolean; rows?: number; error?: string }[]
  latencyMs: number
  language: string
}

/** Ask ClassPulse. The signed-in user's token is attached automatically, so RLS applies. */
export async function askQuestion(question: string, history: ChatTurn[]): Promise<AskResponse> {
  const { data, error } = await supabase.functions.invoke<AskResponse>('ask', {
    body: { question, history: history.slice(-6) },
    timeout: 60_000, // never leave the chat stuck on "Thinking..."
  })
  if (error) {
    if (error.name === 'AbortError' || /abort|timed? ?out/i.test(error.message)) {
      throw new Error('ClassPulse took too long to answer (over 60 s). Please try again.')
    }
    // Pull the real reason out of the HTTP error. Our function sends { error },
    // Supabase's gateway sends { message } or { msg } (e.g. "Invalid JWT", BOOT_ERROR).
    let message = error.message
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.text === 'function') {
      try {
        const text = await ctx.text()
        let reason = text
        try {
          const body = JSON.parse(text)
          reason = body?.error ?? body?.message ?? body?.msg ?? (body?.code ? String(body.code) : text)
        } catch {
          /* not JSON: use the raw text */
        }
        if (reason) message = `${ctx.status}: ${String(reason).slice(0, 300)}`
      } catch {
        /* keep the generic message */
      }
    }
    throw new Error(message)
  }
  if (!data) throw new Error('Empty response from ClassPulse')
  return data
}

// ---------- WhatsApp linking ----------

export interface WhatsAppStatus {
  linked: boolean
  language: string | null
  linked_at: string | null
}

/** Is the signed-in user's account linked to a WhatsApp number? */
export async function getWhatsAppStatus(): Promise<WhatsAppStatus> {
  const rows = unwrap(await supabase.rpc('whatsapp_status'), 'getWhatsAppStatus') as WhatsAppStatus[]
  return rows[0] ?? { linked: false, language: null, linked_at: null }
}

/** Link the phone that received this code to the signed-in user. Throws with a readable message. */
export async function redeemLinkCode(code: string): Promise<void> {
  const { error } = await supabase.rpc('redeem_link_code', { p_code: code })
  if (error) throw new Error(error.message)
}

export async function unlinkWhatsApp(): Promise<void> {
  unwrap(await supabase.rpc('unlink_whatsapp'), 'unlinkWhatsApp')
}