import 'server-only'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

type Run = { meta: { provider: string; model: string; variant: string; commit: string }; cases: { id: string; message: string; output: string }[] }
export type Pair = { id: string; message: string; a: string; b: string }

function load(name: string): Run | null {
  const path = join(process.cwd(), 'evals', 'results', name)
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Run) : null
}

function runs() {
  for (const provider of ['openai', 'fake']) {
    const baseline = load(`baseline-${provider}.json`)
    const candidate = load(`latest-${provider}.json`)
    if (baseline && candidate && baseline.cases.some((c, i) => c.output !== candidate.cases[i]?.output)) {
      return { baseline, candidate }
    }
  }
  return null
}

// Stable per reviewer and case, computed on the server only, so the browser never learns which side is which.
export function candidateIsA(userId: string, caseId: string) {
  return createHash('sha256').update(`${userId}:${caseId}`).digest()[0] % 2 === 0
}

export function loadPairs(userId: string) {
  const r = runs()
  if (!r) return { pairs: [] as Pair[], label: null }
  const base = new Map(r.baseline.cases.map((c) => [c.id, c.output]))
  const pairs = r.candidate.cases
    .filter((c) => base.has(c.id) && base.get(c.id) !== c.output)
    .map((c) => {
      const b = base.get(c.id)!
      return candidateIsA(userId, c.id) ? { id: c.id, message: c.message, a: c.output, b } : { id: c.id, message: c.message, a: b, b: c.output }
    })
  return { pairs, label: `${r.candidate.meta.model}, ${r.candidate.cases.length} cases` }
}

export function hasCase(caseId: string) {
  return !!runs()?.candidate.cases.some((c) => c.id === caseId)
}
