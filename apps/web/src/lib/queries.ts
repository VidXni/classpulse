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
