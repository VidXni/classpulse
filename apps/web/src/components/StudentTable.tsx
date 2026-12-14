  // One row per student, one column per skill, showing the LATEST score
  // and how it moved since the previous one. Students are codes, never names.
import { getObservations }     from '../lib/queries'
import { useQuery }            from '../lib/useQuery'
import { SKILLS, SKILL_LABEL } from '../lib/skills'

function scoreColour(score: number): string {
  if (score <= 2) return 'bg-red-50 text-red-700'
  if (score === 3) return 'bg-amber-50 text-amber-700'
  return 'bg-emerald-50 text-emerald-700'
}

interface Cell {
  latest   : number
  previous?: number
}

interface Props {
  classId      : string
  studentCodes : string[]
  selected    ?: string | null
  onSelect    ?: (code: string) => void
}

export function StudentTable({ classId, studentCodes, selected, onSelect }: Props) {
  const { data: observations, error, loading } = useQuery(`obs-${classId}`, () => getObservations(classId, 4))

  if (loading) return <p className = "text-slate-500">Loading scores...</p>
  if (error) return <p className   = "text-red-600">Could not load scores: {error}</p>

    // Build code -> skill -> { latest, previous }. Observations arrive oldest first.
  const grid = new Map<string, Map<string, Cell>>()
  for (const o of observations ?? []) {
    const code   = o.students.display_code
    const row    = grid.get(code) ?? new Map<string, Cell>()
    const before = row.get(o.skill)
    row.set(o.skill, { latest: o.score, previous: before?.latest })
    grid.set(code, row)
  }

  return (
    <div   className = "overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table className = "w-full text-sm">
    <thead className = "bg-slate-50 text-left text-slate-600">
          <tr>
            <th className = "px-4 py-2 font-medium">Student</th>
            {SKILLS.map((s) => (
              <th key = {s} className = "px-4 py-2 font-medium">
                {SKILL_LABEL[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {studentCodes.map((code) => (
            <tr key       = {code} className = {`border-t border-slate-100 ${selected === code ? 'bg-indigo-50' : ''}`}>
            <td className = "px-4 py-2">
                <button
                  onClick   = {() => onSelect?.(code)}
                  className = "font-mono text-indigo-700 underline decoration-dotted underline-offset-2"
                  title     = "Show this student's progress"
                >
                  {code}
                </button>
              </td>
              {SKILLS.map((skill) => {
                const cell = grid.get(code)?.get(skill)
                if (!cell) {
                  return (
                    <td key = {skill} className = "px-4 py-2 text-slate-300">
                      -
                    </td>
                  )
                }
                const change = cell.previous === undefined ? 0 : cell.latest - cell.previous
                return (
                  <td   key       = {skill} className = "px-4 py-2">
                  <span className = {`inline-block rounded px-2 py-0.5 font-medium ${scoreColour(cell.latest)}`}>
                      {cell.latest}
                    </span>
                    {change !== 0 && (
                      <span
                        className = {`ml-1 text-xs ${change < 0 ? 'text-red-600' : 'text-emerald-600'}`}
                        title     = {`Changed by ${change > 0 ? '+' : ''}${change} since the previous score`}
                      >
                        {change < 0 ? '▼' : '▲'}
                      </span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
        Latest score in the last 4 weeks (1 = needs support, 5 = strong). ▲▼ = change since the previous score. Click a code to see that student's chart.
      </p>
    </div>
  )
}