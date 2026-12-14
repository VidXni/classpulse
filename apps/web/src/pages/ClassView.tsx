  // One class: header + student table.
  // If the class does not exist OR the user may not see it, RLS returns no row,
  // and we show the same "Class not found" -- never revealing that it exists.
import { useState }                                                from 'react'
import { Link, useParams }                                         from 'react-router'
import { getClass, getClassSummary, getObservations, getStudents } from '../lib/queries'
import { useQuery }                                                from '../lib/useQuery'
import { StudentTable }                                            from '../components/StudentTable'
import { SkillMultiples, type ChartPoint }                         from '../components/SkillMultiples'
import { StudentProgress }                                         from '../components/StudentProgress'
import { AskBox }                                                  from '../components/AskBox'

  // Weekly class average per skill, rounded to 1 decimal like the tools.
function weeklyAverages(rows: { skill: string; score: number; noted_on: string }[]): ChartPoint[] {
  const sums = new Map<string, { total: number; n: number; date: string; skill: string }>()
  for (const r of rows) {
    const key      = `${r.noted_on}|${r.skill}`
    const s        = sums.get(key) ?? { total: 0, n: 0, date: r.noted_on, skill: r.skill }
          s.total += r.score
          s.n     += 1
    sums.set(key, s)
  }
  return [...sums.values()].map((s) => ({ date: s.date, skill: s.skill, value: Math.round((s.total / s.n) * 10) / 10 }))
}

export default function ClassView() {
  const { id = '' }  = useParams()
  const cls          = useQuery(`class-${id}`, () => getClass(id))
  const students     = useQuery(`students-${id}`, () => getStudents(id))
  const observations = useQuery(`class-obs-${id}`, () => getObservations(id, 4))
    // Headline numbers come from class_summary: the same function the AI tool uses.
  const className = cls.data?.name ?? ''
  const summary   = useQuery(`summary-${className}`, () =>
    className ? getClassSummary(className, 4): Promise.resolve([]),
  )
  const [selected, setSelected] = useState<string | null>(null)

  if (cls.loading) return <p className = "text-slate-500">Loading class...</p>

    // An invalid id (not a UUID) makes Postgres return an error; treat it as not found too.
  if (cls.error || !cls.data) {
    return (
      <section className = "space-y-3">
      <h1      className = "text-2xl font-semibold text-slate-900">Class not found</h1>
      <p       className = "text-slate-600">This class doesn't exist, or it isn't one of your classes.</p>
      <Link    to        = "/" className = "text-indigo-600 underline">
          Back to your classes
        </Link>
      </section>
    )
  }

  const codes = (students.data ?? []).map((s) => s.display_code)

  return (
    <section className = "space-y-6">
      <div>
        <Link to = "/" className = "text-sm text-indigo-600 underline">
          &larr; All classes
        </Link>
        <h1 className = "mt-2 text-2xl font-semibold text-slate-900">Class {cls.data.name}</h1>
        <p  className = "text-slate-500">
          Grade {cls.data.grade} &middot; {codes.length} students
        </p>
      </div>

      <div className = "space-y-2">
      <h2  className = "text-sm font-medium text-slate-700">Class average per skill, last 4 weeks</h2>
        {observations.loading && <p className="text-slate-500">Loading charts...</p>}
        {observations.error && <p className="text-red-600">Could not load charts: {observations.error}</p>}
        {summary.error && <p className="text-red-600">Could not load summary: {summary.error}</p>}
        {observations.data && (
          <SkillMultiples
            points         = {weeklyAverages(observations.data)}
            renderHeadline = {(skill) => {
              const row = summary.data?.find((r) => r.skill === skill)
              if (!row) return null
              const trend = Number(row.trend)
              return (
                <p      className = "text-xs text-slate-500">
                <strong className = "text-2xl font-semibold text-slate-900">{Number(row.avg_score).toFixed(1)}</strong>
                <span   className = "ml-1">
                    {trend === 0 ? 'steady' : `${trend > 0 ? '▲' : '▼'} ${Math.abs(trend).toFixed(1)}`}
                  </span>
                </p>
              )
            }}
          />
        )}
        <p  className = "text-xs text-slate-500">
        Big number    = 4-week average; ▲▼ = recent 2 weeks vs the 2 before. Scale 1 (needs support) to 5 (strong).
        </p>
      </div>

      <AskBox
        key         = {cls.data.id}
        suggestions = {[
          `How is ${cls.data.name} doing in self-control?`,
          `Which students in ${cls.data.name} need help with self-control?`,
          'How can I help a child focus in class?',
        ]}
      />

      {selected && <StudentProgress code={selected} onClose={() => setSelected(null)} />}

      {students.loading && <p className="text-slate-500">Loading students...</p>}
      {students.error && <p className="text-red-600">Could not load students: {students.error}</p>}
      {students.data && (
        <StudentTable classId={id} studentCodes={codes} selected={selected} onSelect={setSelected} />
      )}
    </section>
  )
}