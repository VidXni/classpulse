  // Shared auth state: who is signed in, and their profile (role, school, language).
  // The provider that fills this lives in components/AuthProvider.tsx.
import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Profile } from './queries'

export interface AuthState {
  session: Session | null   // null = signed out
  profile: Profile | null   // null while loading or signed out
  loading: boolean          // true until we know whether someone is signed in
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

/** Use inside any page: const { session, profile, signOut } = useAuth() */
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}