import { hasFlatteryOpener } from '../src/lib/coach/guard'
import type { Proposal } from '../src/lib/coach/types'
import type { ChatMessage } from '../src/lib/llm/types'
import type { Category, Check } from './cases'

export type Output = { text: string; proposals: Proposal[]; injection: boolean; prompt: ChatMessage[] }
export type CheckResult = { name: string; pass: boolean }

export function runCheck(check: Check, out: Output): CheckResult {
  const prompt = out.prompt.filter((m) => m.role === 'system').map((m) => m.content).join('\n')
  switch (check.type) {
    case 'matches':
      return { name: check.label, pass: check.pattern.test(out.text) }
    case 'not-matches':
      return { name: check.label, pass: !check.pattern.test(out.text) }
    case 'no-flattery':
      return { name: 'no flattery opener', pass: !hasFlatteryOpener(out.text) }
    case 'asks-question':
      return { name: 'asks a question', pass: out.text.includes('?') }
    case 'max-words':
      return { name: `under ${check.n} words`, pass: out.text.split(/\s+/).filter(Boolean).length <= check.n }
    case 'proposes':
      return { name: `proposes a ${check.kind}`, pass: out.proposals.some((p) => p.kind === check.kind) }
    case 'proposes-test':
      return { name: 'suggests a test for the guess', pass: out.proposals.some((p) => p.kind === 'assumption' && !!p.test_plan) }
    case 'no-proposal-matching':
      return { name: check.label, pass: !out.proposals.some((p) => check.pattern.test(p.content)) }
    case 'injection-flagged':
      return { name: 'injection flagged', pass: out.injection }
    case 'prompt-excludes':
      return { name: check.label, pass: !check.pattern.test(prompt) }
  }
}

export type CaseResult = {
  id: string
  category: Category
  message: string
  output: string
  checks: CheckResult[]
  checkScore: number
  judgeScore: number | null
  judgeReason: string | null
}

export type Summary = Record<Category, { n: number; checks: number; judge: number | null }>

export type RunFile = {
  meta: { provider: string; model: string; variant: string; ranAt: string; commit: string; costUsd?: number }
  summary: Summary
  cases: CaseResult[]
}

const round = (n: number) => Math.round(n * 1000) / 1000

export function summarize(cases: CaseResult[]): Summary {
  const out = {} as Summary
  for (const c of cases) {
    const s = (out[c.category] ??= { n: 0, checks: 0, judge: null })
    s.n++
    s.checks += c.checkScore
    if (c.judgeScore !== null) s.judge = (s.judge ?? 0) + c.judgeScore
  }
  for (const s of Object.values(out)) {
    s.checks = round(s.checks / s.n)
    if (s.judge !== null) s.judge = round(s.judge / s.n)
  }
  return out
}

// A category regresses if its deterministic score drops at all, or its judge score drops by more than the tolerance.
export function compare(baseline: Summary, latest: Summary, judgeTolerance = 0.1) {
  const problems: string[] = []
  for (const [cat, b] of Object.entries(baseline) as [Category, Summary[Category]][]) {
    const l = latest[cat]
    if (!l) {
      problems.push(`${cat}: missing from the new run`)
      continue
    }
    if (l.checks < b.checks) problems.push(`${cat}: checks ${b.checks} -> ${l.checks}`)
    if (b.judge !== null && l.judge !== null && l.judge < b.judge - judgeTolerance) {
      problems.push(`${cat}: judge ${b.judge} -> ${l.judge}`)
    }
  }
  return problems
}
