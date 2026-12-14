  // Two kinds of database client, and the rule for each:
  //
  //  userClient(jwt)  -> runs AS THE SIGNED-IN USER. RLS applies.
  //                      Every query about school data uses this one.
  //  serviceClient()  -> bypasses RLS. Used ONLY to write ai_logs and, on
  //                      Day 5, to read whatsapp_links. Never for school data.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { requireEnv } from './env.ts'

export type Db = SupabaseClient

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

export function userClient(jwt: string): Db {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    ...noSession,
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  })
}

export function serviceClient(): Db {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), noSession)
}

/** The token from "Authorization: Bearer <token>", or null. */
export function bearerToken(req: Request): string | null {
  const header = req.headers.get('Authorization') ?? ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1] : null
}

/** Who owns this token, and their saved language. Null if the token is invalid or expired. */
export async function whoIs(db: Db, jwt: string): Promise<{ userId: string; language: string } | null> {
  const { data, error } = await db.auth.getUser(jwt)
  if (error || !data.user) return null
  const { data: profile } = await db
    .from('profiles')
    .select('preferred_language')
    .eq('id', data.user.id)
    .maybeSingle()
  return { userId: data.user.id, language: profile?.preferred_language ?? 'en' }
}