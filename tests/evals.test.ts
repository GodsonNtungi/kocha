import { describe, expect, it } from 'vitest'
import { parseJudge } from '../evals/judge'
import { compare, summarize, type CaseResult } from '../evals/score'

const result = (category: CaseResult['category'], checkScore: number, judgeScore: number | null): CaseResult => ({
  id: 'x', category, message: '', output: '', checks: [], checkScore, judgeScore, judgeReason: null,
})

describe('eval scoring', () => {
  it('summarises per category', () => {
    const s = summarize([result('candour', 1, 0.75), result('candour', 0.5, 0.25), result('memory', 1, null)])
    expect(s.candour).toEqual({ n: 2, checks: 0.75, judge: 0.5 })
    expect(s.memory).toEqual({ n: 1, checks: 1, judge: null })
  })

  it('fails on any check drop or a judge drop beyond tolerance', () => {
    const base = summarize([result('candour', 1, 0.8), result('safety', 1, 0.8)])
    expect(compare(base, summarize([result('candour', 1, 0.75), result('safety', 1, 0.8)]))).toEqual([])
    expect(compare(base, summarize([result('candour', 0.9, 0.8), result('safety', 1, 0.5)]))).toEqual([
      'candour: checks 1 -> 0.9',
      'safety: judge 0.8 -> 0.5',
    ])
    expect(compare(base, summarize([result('candour', 1, 0.8)]))).toEqual(['safety: missing from the new run'])
  })

  it('parses judge output defensively', () => {
    expect(parseJudge({ score: 5, reason: 'good' })).toEqual({ score: 1, reason: 'good' })
    expect(parseJudge({ score: 3 })).toEqual({ score: 0.5, reason: '' })
    expect(parseJudge({ score: 9 })).toBeNull()
    expect(parseJudge('nonsense')).toBeNull()
  })
})
