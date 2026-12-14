  // The five skills in a FIXED order, each with a FIXED colour.
  // Colour follows the skill everywhere (class chart, student chart, legend),
  // so "focus" is always the same colour. Order and colours come from a
  // palette checked for colour-blind separation; do not reorder.
export const SKILLS = ['self-control', 'empathy', 'focus', 'teamwork', 'resilience'] as const
export type Skill = (typeof SKILLS)[number]

export const SKILL_COLOUR: Record<Skill, string> = {
  'self-control': '#257de0', // blue
  empathy: '#f47230',        // orange
  focus: '#00b894',          // aqua
  teamwork: '#f2a600',       // yellow
  resilience: '#ee7fac',     // magenta
}

export const SKILL_LABEL: Record<Skill, string> = {
  'self-control': 'Self-control',
  empathy: 'Empathy',
  focus: 'Focus',
  teamwork: 'Teamwork',
  resilience: 'Resilience',
}

/** '2026-12-05' -> '5 Dec' */
export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}