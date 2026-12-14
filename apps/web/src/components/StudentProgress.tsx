// Drill-down for one student: one small chart per skill over 8 weeks.
// Uses student_progress -- the same function behind the AI's
// get_student_progress tool.
import { getStudentProgress } from '../lib/queries'
import { useQuery } from '../lib/useQuery'
import { SkillMultiples } from './SkillMultiples'

export function StudentProgress({ code, onClose }: { code: string; onClose: () => void }) {
  const { data, error, loading } = useQuery(`progress-${code}`, () => getStudentProgress(code, undefined, 8))

  return (
    <section className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">
          Student <span className="font-mono">{code}</span>
          <span className="ml-2 text-sm font-normal text-slate-500">last 8 weeks</span>
        </h2>
        <button onClick={onClose} className="text-sm text-slate-500 underline">
          Close
        </button>
      </div>
      {loading && <p className="text-slate-500">Loading progress...</p>}
      {error && <p className="text-red-600">Could not load progress: {error}</p>}
      {data && (
        <SkillMultiples
          points={data.map((p) => ({ date: p.noted_on, skill: p.skill, value: p.score }))}
          renderHeadline={(skill) => {
            const rows = data.filter((p) => p.skill === skill)
            const last = rows[rows.length - 1]
            if (!last) return null
            const change = last.change ?? 0
            return (
              <p className="text-xs text-slate-500">
                Latest <strong className="text-base text-slate-900">{last.score}</strong>
                {change !== 0 && ` · ${change > 0 ? '▲' : '▼'} ${Math.abs(change)}`}
              </p>
            )
          }}
        />
      )}
    </section>
  )
}