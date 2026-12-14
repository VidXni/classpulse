  // One small line chart per skill ("small multiples"), all on the same 1-5 scale.
  // Why not one chart with five lines? Skills often share the same values
  // (e.g. four skills averaging 3.0), and their lines would hide each other.
  // Separate panels never overlap, need no legend, and each can carry a
  // headline number. Colour stays fixed per skill everywhere.
import type { ReactNode } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { SKILLS, SKILL_COLOUR, SKILL_LABEL, shortDate, type Skill } from '../lib/skills'

export interface ChartPoint {
  date: string // ISO date, e.g. '2026-12-05'
  skill: string
  value: number
}

interface TooltipProps {
  active?: boolean
  label?: string
  payload?: { value?: number | string }[]
}

// Value leads, date follows.
function PointTooltip({ active, label, payload }: TooltipProps) {
  const v = payload?.[0]?.value
  if (!active || v === undefined || !label) return null
  return (
    <div className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs shadow">
      <strong className="text-slate-900">{typeof v === 'number' ? v.toFixed(1) : v}</strong>
      <span className="ml-1 text-slate-500">{shortDate(label)}</span>
    </div>
  )
}

interface Props {
  points: ChartPoint[]
  /** Optional headline under each skill name, e.g. the class average and trend. */
  renderHeadline?: (skill: Skill) => ReactNode
  height?: number
}

export function SkillMultiples({ points, renderHeadline, height = 120 }: Props) {
  if (points.length === 0) {
    return <p className="text-sm text-slate-500">No scores in this period.</p>
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {SKILLS.map((skill) => {
        const data = points
          .filter((p) => p.skill === skill)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((p) => ({ date: p.date, value: p.value }))

        return (
          <figure key={skill} className="rounded-xl border border-slate-200 bg-white p-3">
            <figcaption>
              <p className="text-sm font-medium text-slate-700">{SKILL_LABEL[skill]}</p>
              {renderHeadline?.(skill)}
            </figcaption>
            {data.length === 0 ? (
              <p className="py-6 text-xs text-slate-400">No scores</p>
            ) : (
              <ResponsiveContainer width="100%" height={height}>
                <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -28 }}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={shortDate}
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={12}
                  />
                  <YAxis
                    domain={[1, 5]}
                    ticks={[1, 3, 5]}
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<PointTooltip />} cursor={{ stroke: '#94a3b8', strokeWidth: 1 }} />
                  <Line
                    type="linear"
                    dataKey="value"
                    stroke={SKILL_COLOUR[skill]}
                    strokeWidth={2}
                    dot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: SKILL_COLOUR[skill] }}
                    activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff' }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </figure>
        )
      })}
    </div>
  )
}