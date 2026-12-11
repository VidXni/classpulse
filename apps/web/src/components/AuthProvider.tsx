  // Watches Supabase Auth and keeps the session + profile available to every page.
import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { AuthContext } from '../lib/auth'
import type { Profile } from '../lib/queries'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionLoaded, setSessionLoaded] = useState(false)
  // The last profile we loaded, tagged with whose it is. Tagging it means
  // we never show one user's profile after another user signs in.
  const [loaded, setLoaded] = useState<{ userId: string; profile: Profile | null } | null>(null)

  // 1. Learn the current session, then follow every change
  //    (sign in, sign out, token refresh, return from Google).
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionLoaded(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      // Keep this callback synchronous: Supabase warns that awaiting
      // other Supabase calls in here can deadlock. The profile is
      // loaded by the effect below instead.
      setSession(newSession)
      setSessionLoaded(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // 2. Whenever the signed-in user changes, load their profile row.
  const userId = session?.user.id ?? null
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) console.error('Could not load profile:', error.message)
        setLoaded({ userId, profile: data ?? null })
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  // Derived, not stored: the profile counts only if it belongs to the current user.
  const profileReady = !userId || loaded?.userId === userId
  const profile = userId && loaded?.userId === userId ? loaded.profile : null

  async function signOut() {
    await supabase.auth.signOut()
  }

  const loading = !sessionLoaded || !profileReady

  return (
    <AuthContext.Provider value={{ session, profile, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}