  // Wraps every page that needs a signed-in user with a role.
  // This is about user experience (not showing empty pages), NOT security:
  // the database's RLS is what actually protects the data.
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../lib/auth'

export function RequireAuth() {
  const { session, profile, loading, signOut } = useAuth()
  const location = useLocation()

  if (loading) {
    return <p className="p-8 text-slate-500">Loading...</p>
  }

  // Not signed in: go to /login, remembering where they wanted to go.
  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  // Signed in (e.g. a new Google account) but no role assigned yet.
  if (!profile?.role) {
    return (
      <main className="min-h-screen grid place-items-center bg-slate-50 p-6">
        <div className="max-w-sm rounded-xl bg-white p-6 shadow text-center space-y-3">
          <h1 className="text-lg font-semibold">Almost there</h1>
          <p className="text-slate-600">
            You're signed in as {session.user.email}, but no class has been assigned to you yet.
            Ask your ClassPulse admin to set up your account.
          </p>
          <button onClick={signOut} className="text-indigo-600 underline">
            Sign out
          </button>
        </div>
      </main>
    )
  }

  return <Outlet />
}