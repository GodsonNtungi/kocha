import { describe, expect, it } from 'vitest'
import { confidence, dateChoices, defaultVerdictDate, dueLabel, nextReviewDate, record, reviewQueue, type LedgerEvent, type LedgerMemory } from '@/lib/ledger'
import { formatDay } from '@/lib/labels'

const TODAY = '2026-12-05' // a Saturday

const mem = (over: Partial<LedgerMemory>): LedgerMemory => ({
  id: Math.random().toString(36), kind: 'commitment', content: 'x', state: 'open', due_date: null, test_plan: null, closed_at: null, created_at: '2026-11-20T10:00:00Z', ...over,
})
const ev = (over: Partial<LedgerEvent>): LedgerEvent => ({
  id: Math.random().toString(36), memory_id: 'm', type: 'evidence', stance: null, note: null, from_state: null, to_state: null, verdict: null, reason: null, created_at: `${TODAY}T09:00:00Z`, ...over,
})

describe('ledger rules', () => {
  it('labels due dates relative to today', () => {
    expect(formatDay('2026-12-12')).toBe('Sat 12 Dec')
    expect(dueLabel('2026-12-05', TODAY)).toBe('Due today')
    expect(dueLabel('2026-12-06', TODAY)).toBe('Due tomorrow')
    expect(dueLabel('2026-12-09', TODAY)).toBe('Due Wed 9 Dec')
    expect(dueLabel('2026-12-04', TODAY)).toBe('1 day late')
    expect(dueLabel('2026-12-02', TODAY)).toBe('3 days late')
    expect(dueLabel(null, TODAY)).toBe('No date')
  })

  it('confidence moves with evidence and a verdict overrides it', () => {
    expect(confidence('unverified', [])).toMatchObject({ level: 0, words: 'No evidence yet' })
    const mixed = [ev({ stance: 'for' }), ev({ stance: 'against' }), ev({ stance: 'against' })]
    expect(confidence('testing', mixed)).toMatchObject({ level: 1, support: 1, against: 2, words: 'Weak' })
    const strong = [ev({ stance: 'for' }), ev({ stance: 'for' }), ev({ stance: 'for' }), ev({ type: 'state', to_state: 'testing' })]
    expect(confidence('testing', strong)).toMatchObject({ level: 4, support: 3, against: 0, words: 'Strong' })
    expect(confidence('verified', mixed).level).toBe(5)
    expect(confidence('disproved', strong)).toMatchObject({ level: 0, words: 'Proved wrong' })
  })

  it('records kept and missed promises per day, counting each miss once', () => {
    const days = record(
      [
        mem({ state: 'done', closed_at: '2026-12-03T15:00:00Z' }),
        mem({ state: 'open', due_date: '2026-12-02' }),
        mem({ state: 'open', due_date: TODAY }), // due today is not missed yet
        mem({ state: 'dropped', closed_at: '2026-12-01T10:00:00Z' }),
        mem({ state: 'done', closed_at: '2026-10-01T10:00:00Z' }), // outside the window
      ],
      [ev({ type: 'review', verdict: 'missed', created_at: '2026-12-04T18:00:00Z' }), ev({ type: 'review', verdict: 'kept' })],
      TODAY,
    )
    expect(days).toHaveLength(14)
    expect(days[0].date).toBe('2026-11-22')
    expect(days.at(-1)!.date).toBe(TODAY)
    const totals = days.reduce((t, d) => ({ kept: t.kept + d.kept, missed: t.missed + d.missed }), { kept: 0, missed: 0 })
    expect(totals).toEqual({ kept: 1, missed: 2 })
    expect(days.find((d) => d.date === '2026-12-03')!.kept).toBe(1)
    expect(days.find((d) => d.date === '2026-12-02')!.missed).toBe(1)
  })

  it('the review asks about due promises and running tests only, oldest first', () => {
    const q = reviewQueue(
      [
        mem({ content: 'late promise', due_date: '2026-12-01' }),
        mem({ content: 'future promise', due_date: '2026-12-09' }),
        mem({ content: 'kept promise', state: 'done', due_date: '2026-12-01' }),
        mem({ content: 'test due', kind: 'assumption', state: 'testing', due_date: '2026-12-04' }),
        mem({ content: 'guess not tested', kind: 'assumption', state: 'unverified', due_date: null }),
        mem({ content: 'today promise', due_date: TODAY }),
      ],
      TODAY,
    )
    expect(q.map((m) => m.content)).toEqual(['late promise', 'test due', 'today promise'])
  })

  it('finds the next review day and offers sensible dates', () => {
    expect(nextReviewDate(6, TODAY)).toBe(TODAY)
    expect(nextReviewDate(0, TODAY)).toBe('2026-12-06')
    expect(nextReviewDate(5, TODAY)).toBe('2026-12-11')
    expect(dateChoices(TODAY)).toEqual(['2026-12-06', '2026-12-07', '2026-12-11', '2026-12-19'])
    expect(defaultVerdictDate(TODAY)).toBe('2026-12-11')
    // on a Friday, "Friday" means next week and tomorrow is Saturday
    expect(dateChoices('2026-12-04')).toEqual(['2026-12-05', '2026-12-07', '2026-12-11', '2026-12-18'])
  })
})
