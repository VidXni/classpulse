  // Home page: one card per class the user can see.
  // Teachers see their own classes, leaders their whole school, admin everything.
  // The SAME query serves all three: RLS decides what comes back.
import { Link }           from 'react-router'
import { useAuth }        from '../lib/auth'
import { listMyClasses }  from '../lib/queries'
import { useQuery }       from '../lib/useQuery'
import { SchoolOverview } from '../components/SchoolOverview'
import { AskBox }         from '../components/AskBox'

export default function Dashboard() {
  const { profile }                       = useAuth()
  const { data: classes, error, loading } = useQuery('my-classes', listMyClasses)

    // Leaders and admin compare classes; teachers just pick one.
  const isOverseer = profile?.role === 'leader' || profile?.role === 'admin'

  const heading         = 
        profile?.role === 'leader' ? `${classes?.[0]?.school_name ?? 'Your school'}: all classes`
  :     profile?.role === 'admin' ? 'All classes'
    :  'Your classes'

    // Group by school, so a leader or admin sees a clear structure.
  const bySchool = new Map<string, NonNullable<typeof classes>>()
  for (const c of classes ?? []) {
    const school = c.school_name ?? 'Unknown school'
    bySchool.set(school, [...(bySchool.get(school) ?? []), c])
  }

  return (
    <section className = "space-y-6">
    <h1      className = "text-2xl font-semibold text-slate-900">{heading}</h1>

      {loading && <p className="text-slate-500">Loading classes...</p>}
      {error && <p className="text-red-600">Could not load classes: {error}</p>}
      {!loading && !error && classes?.length === 0 && (
        <p className = "text-slate-600">No classes are assigned to you yet.</p>
      )}

      {[...bySchool.entries()].map(([school, list]) => (
        <div key = {school} className = "space-y-3">
          {(profile?.role === 'admin' || bySchool.size > 1) && (
            <h2 className = "text-sm font-medium uppercase tracking-wide text-slate-500">{school}</h2>
          )}
          {isOverseer && <SchoolOverview classes={list} />}
          <div className = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((c) => (
              <Link
                key       = {c.class_id}
                to        = {`/classes/${c.class_id}`}
                className = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow"
              >
                <p className = "text-2xl font-semibold text-slate-900">{c.class_name}</p>
                <p className = "text-sm text-slate-500">Grade {c.grade}</p>
                <p className = "mt-3 text-sm text-slate-700">{c.students} students</p>
              </Link>
            ))}
          </div>
        </div>
      ))}
      <AskBox suggestions = {['Which classes can I see?', 'How can I help a child focus in class?']} />
    </section>
  )
}