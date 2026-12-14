  // Leader / admin view: every class they can see, compared skill by skill.
  // One row per class, one column per skill, each cell the 4-week average and
  // trend from class_summary -- the same numbers the class page and the AI use.
  // No leader-specific query: RLS already limits the classes to their school.
import { Link } from 'react-router'
import { getClassSummary, type MyClass, type SkillSummary } from '../lib/queries'
import { useQuery } from '../lib/useQuery'
import { SKILLS, SKILL_COLOUR, SKILL_LABEL } from '../lib/skills'

function cellColour(avg: number): string {
  if (avg < 2.5) return 'bg-red-50 text-red-700'
  if (avg < 3.5) return 'bg-amber-50 text-amber-700'
  return 'bg-emerald-50 text-emerald-700'
}

export function SchoolOverview({ classes }: { classes: MyClass[] }) {
  const names = classes.map((c) => c.class_name)
  // One class_summary call per class, in parallel. Fine for a school's handful of classes.
  const { data, error, loading } = useQuery(`overview-${names.join(',')}`, async () => {
    const results = await Promise.all(names.map((n) => getClassSummary(n, 4)))
    return new Map<string, SkillSummary[]>(names.map((n, i) => [n, results[i]]))
  })

  if (loading) return <p className="text-slate-500">Loading school overview...</p>
  if (error) return <p className="text-red-600">Could not load overview: {error}</p>

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-600">
          <tr>
            <th className="px-4 py-2 font-medium">Class</th>
            {SKILLS.map((s) => (
              <th key={s} className="px-4 py-2 font-medium">
                <span className="flex items-center gap-2">
                  <span className="inline-block h-0.5 w-3" style={{ backgroundColor: SKILL_COLOUR[s] }} />
                  {SKILL_LABEL[s]}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {classes.map((c) => (
            <tr key={c.class_id} className="border-t border-slate-100">
              <td className="px-4 py-2">
                <Link to={`/classes/${c.class_id}`} className="font-medium text-indigo-700 underline">
                  {c.class_name}
                </Link>
                <span className="ml-2 text-xs text-slate-500">{c.students} students</span>
              </td>
              {SKILLS.map((skill) => {
                const row = data?.get(c.class_name)?.find((r) => r.skill === skill)
                if (!row) {
                  return (
                    <td key={skill} className="px-4 py-2 text-slate-300">
                      -
                    </td>
                  )
                }
                const avg = Number(row.avg_score)
                const trend = Number(row.trend)
                return (
                  <td key={skill} className="px-4 py-2">
                    <span className={`inline-block rounded px-2 py-0.5 font-medium ${cellColour(avg)}`}>
                      {avg.toFixed(1)}
                    </span>
                    {trend !== 0 && (
                      <span className={`ml-1 text-xs ${trend < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {trend < 0 ? '▼' : '▲'} {Math.abs(trend).toFixed(1)}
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
        4-week class averages (red below 2.5, amber 2.5 to 3.4, green 3.5 and above). ▲▼ = recent 2 weeks vs the 2
        before. Click a class for detail.
      </p>
    </div>
  )
}