  // The frame around every signed-in page: header with name, role and sign out.
import { Link, Outlet } from 'react-router'
import { useAuth }      from '../lib/auth'

const ROLE_LABEL: Record<string, string> = {
  teacher: 'Teacher',
  leader : 'School leader',
  admin  : 'Admin',
}

export function AppLayout() {
  const { profile, session, signOut } = useAuth()

  return (
    <div    className = "min-h-screen bg-slate-50">
    <header className = "border-b border-slate-200 bg-white">
    <div    className = "mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
    <Link   to        = "/" className = "text-lg font-semibold text-indigo-600">
            ClassPulse
          </Link>
          <div  className = "flex items-center gap-3 text-sm">
          <Link to        = "/whatsapp" className = "text-slate-600 underline hover:text-slate-900">
              Link WhatsApp
            </Link>
            <span className = "text-slate-700">{profile?.full_name ?? session?.user.email}</span>
            {profile?.role && (
              <span className = "rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                {ROLE_LABEL[profile.role] ?? profile.role}
              </span>
            )}
            <button onClick = {signOut} className = "text-slate-500 underline hover:text-slate-800">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className = "mx-auto max-w-5xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  )
}