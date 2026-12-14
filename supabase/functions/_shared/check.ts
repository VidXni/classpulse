  // The answer check: every student code and every number in the reply
  // must appear in the tool results (or the question). Catches invented figures.

const CODE = /\b[0-9][A-Za-z]-[0-9]{2}\b/g
const NUMBER = /(?<![A-Za-z0-9-])\d+(?:\.\d+)?(?![A-Za-z0-9-])/g

function numbersIn(text: string): number[] {
  return [...text.matchAll(NUMBER)].map((m) => Number(m[0]))
}

/** Returns the list of unsupported items; empty = answer passes. */
export function unsupportedClaims(answer: string, toolOutputJson: string, question: string): string[] {
  const evidence = `${toolOutputJson}\n${question}`
  const problems: string[] = []

  // 1. Student codes must come from the evidence.
  const knownCodes = new Set([...evidence.matchAll(CODE)].map((m) => m[0].toUpperCase()))
  for (const m of answer.matchAll(CODE)) {
    if (!knownCodes.has(m[0].toUpperCase())) problems.push(`code ${m[0]}`)
  }

  // 2. Numbers must come from the evidence. The 1-5 scale itself and
  //    small counts of weeks are allowed; codes are removed first.
  const known = numbersIn(evidence.replace(CODE, ' '))
  for (const n of numbersIn(answer.replace(CODE, ' '))) {
    if (Number.isInteger(n) && n >= 0 && n <= 5) continue
    const ok = known.some((k) => Math.abs(k - n) < 0.051) // 3.2 matches 3.198 / 3.20
    if (!ok) problems.push(`number ${n}`)
  }
  return problems
}