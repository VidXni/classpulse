import { useState, type FormEvent }           from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { supabase }                           from '../lib/supabase'
import { useAuth }                            from '../lib/auth'

export default function Login() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Already signed in? Skip the form.
  if (!loading && session) return <Navigate to={from} replace />

  async function signInWithEmail(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) {
      // Same message for wrong email or wrong password: don't reveal which accounts exist.
      setError('Email or password is incorrect.')
      return
    }
    navigate(from, { replace: true })
  }

  async function signInWithGoogle() {
    setError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      // Come back to this app (localhost now, the live URL later).
      options: { redirectTo: window.location.origin },
    })
    if (error) setError(error.message)
  }

  return (
    <main className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow space-y-5">
        <div>
          <h1 className="text-2xl font-semibold text-indigo-600">ClassPulse</h1>
          <p className="text-sm text-slate-500">Sign in to see your classes</p>
        </div>

        <form onSubmit={signInWithEmail} className="space-y-3">
          <label className="block">
            <span className="text-sm text-slate-700">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="text-sm text-slate-700">Password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
            />
          </label>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-indigo-600 py-2 font-medium text-white disabled:opacity-50"
          >
            {busy ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          <div className="h-px flex-1 bg-slate-200" /> or <div className="h-px flex-1 bg-slate-200" />
        </div>

        <button
          onClick={signInWithGoogle}
          className="w-full rounded-md border border-slate-300 py-2 font-medium text-slate-700"
        >
          Continue with Google
        </button>
      </div>
    </main>
  )
}