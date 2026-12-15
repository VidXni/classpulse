  // Get a real Supabase session for a linked teacher, so WhatsApp questions
  // run AS THAT TEACHER and RLS applies exactly as in the dashboard.
  //
  // How: the service client creates a one-time sign-in link for the user
  // (never emailed), and we immediately exchange it for a session.
  // Supabase itself signs the token, so this works with any JWT key type.
  // Tokens are cached until shortly before they expire.
import { createClient } from 'npm:@supabase/supabase-js@2'
import type { Db }      from './auth.ts'
import { requireEnv }   from './env.ts'

const cache = new Map<string, { token: string; expiresAt: number }>()

export async function tokenForUser(service: Db, userId: string): Promise<string> {
  const cached = cache.get(userId)
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token

  const { data: user, error: userErr } = await service.auth.admin.getUserById(userId)
  if (userErr || !user.user?.email) throw new Error(`No email for user ${userId}: ${userErr?.message}`)

  const { data: link, error: linkErr } = await service.auth.admin.generateLink({
    type : 'magiclink',
    email: user.user.email,
  })
  if (linkErr || !link.properties?.hashed_token) throw new Error(`generateLink failed: ${linkErr?.message}`)

  const anon = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: verified, error: otpErr } = await anon.auth.verifyOtp({
    type      : 'magiclink',
    token_hash: link.properties.hashed_token,
  })
  if (otpErr || !verified.session) throw new Error(`verifyOtp failed: ${otpErr?.message}`)

  const session = verified.session
  cache.set(userId, { token: session.access_token, expiresAt: (session.expires_at ?? 0) * 1000 })
  return session.access_token
}