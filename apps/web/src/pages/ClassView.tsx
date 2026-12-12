// One class: header + student table.
// If the class does not exist OR the user may not see it, RLS returns no row,
// and we show the same "Class not found" -- never revealing that it exists.
import { Link, useParams } from 'react-router'
import { getClass, getStudents } from '../lib/queries'
import { useQuery } from '../lib/useQuery'
import { StudentTable } from '../components/StudentTable'

export default function ClassView() {
  const { id = '' } = useParams()
  const cls = useQuery(`class-${id}`, () => getClass(id))
  const students = useQuery(`students-${id}`, () => getStudents(id))

  if (cls.loading) return <p className="text-slate-500">Loading class...</p>

  // An invalid id (not a UUID) makes Postgres return an error; treat it as not found too.
  if (cls.error || !cls.data) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold text-slate-900">Class not found</h1>
        <p className="text-slate-600">This class doesn't exist, or it isn't one of your classes.</p>
        <Link to="/" className="text-indigo-600 underline">
          Back to your classes
        </Link>
      </section>
    )
  }

  const codes = (students.data ?? []).map((s) => s.display_code)

  return (
    <section className="space-y-6">
      <div>
        <Link to="/" className="text-sm text-indigo-600 underline">
          &larr; All classes
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Class {cls.data.name}</h1>
        <p className="text-slate-500">
          Grade {cls.data.grade} &middot; {codes.length} students
        </p>
      </div>

      {students.loading && <p className="text-slate-500">Loading students...</p>}
      {students.error && <p className="text-red-600">Could not load students: {students.error}</p>}
      {students.data && <StudentTable classId={id} studentCodes={codes} />}
    </section>
  )
}