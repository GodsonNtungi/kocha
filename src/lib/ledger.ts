// Pure ledger rules shared by the server pages and the browser. Dates are UTC days (YYYY-MM-DD).
import { addDays, formatDay, weekday } from './labels'

export type LedgerMemory = {
  id: string
  kind: 'commitment' | 'assumption'
  content: string
  state: string
  due_date: string | null
  test_plan: string | null
  closed_at: string | null
  created_at: string
}

export type LedgerEvent = {
  id: string
  memory_id: string
  type: 'evidence' | 'state' | 'review'
  stance: 'for' | 'against' | null
  note: string | null
  from_state: string | null
  to_state: string | null
  verdict: 'kept' | 'partly' | 'missed' | null
  reason: string | null
  created_at: string
}

export const LEDGER_MEMORY_COLUMNS = 'id, kind, content, state, due_date, test_plan, closed_at, created_at'
export const LEDGER_EVENT_COLUMNS = 'id, memory_id, type, stance, note, from_state, to_state, verdict, reason, created_at'

export function dueLabel(due: string | null, today: string) {
  if (!due) return 'No date'
  if (due === today) return 'Due today'
  if (due === addDays(today, 1)) return 'Due tomorrow'
  if (due > today) return `Due ${formatDay(due)}`
  const late = Math.round((Date.parse(today) - Date.parse(due)) / 86400000)
  return late === 1 ? '1 day late' : `${late} days late`
}

// How sure the founder can be, on a 0 to 5 scale. A verdict overrides the evidence count.
export function confidence(state: string, events: LedgerEvent[]) {
  const evidence = events.filter((e) => e.type === 'evidence')
  const support = evidence.filter((e) => e.stance === 'for').length
  const against = evidence.length - support
  let level = evidence.length ? Math.max(1, Math.min(4, 2 + support - against)) : 0
  if (state === 'verified') level = 5
  if (state === 'disproved') level = 0
  const words =
    state === 'verified' ? 'Confirmed'
    : state === 'disproved' ? 'Proved wrong'
    : !evidence.length ? 'No evidence yet'
    : ['', 'Weak', 'Mixed', 'Leaning yes', 'Strong'][level]
  return { level, support, against, words }
}

export type Day = { date: string; kept: number; missed: number }

// Kept: a promise closed as done that day. Missed: a review answered "missed" or "partly" that day,
// or a promise still open after its due day. Each miss is counted once.
export function record(commitments: LedgerMemory[], events: LedgerEvent[], today: string, days = 14): Day[] {
  const out: Day[] = Array.from({ length: days }, (_, i) => ({ date: addDays(today, i - days + 1), kept: 0, missed: 0 }))
  const at = new Map(out.map((d) => [d.date, d]))
  for (const c of commitments) {
    if (c.state === 'done' && c.closed_at) {
      const d = at.get(c.closed_at.slice(0, 10))
      if (d) d.kept++
    }
    if (c.state === 'open' && c.due_date && c.due_date < today) {
      const d = at.get(c.due_date)
      if (d) d.missed++
    }
  }
  for (const e of events) {
    if (e.type === 'review' && (e.verdict === 'missed' || e.verdict === 'partly')) {
      const d = at.get(e.created_at.slice(0, 10))
      if (d) d.missed++
    }
  }
  return out
}

// What the weekly review asks about: open promises and running tests whose date has come.
export function reviewQueue(items: LedgerMemory[], today: string) {
  return items
    .filter((m) => m.due_date && m.due_date <= today && (m.kind === 'commitment' ? m.state === 'open' : m.state === 'testing'))
    .sort((a, b) => (a.due_date! < b.due_date! ? -1 : a.due_date! > b.due_date! ? 1 : a.kind.localeCompare(b.kind)))
}

export function nextReviewDate(reviewDay: number, today: string) {
  return addDays(today, (reviewDay - weekday(today) + 7) % 7)
}

// Date choices offered when a founder sets or moves a date: the next few useful days.
export function dateChoices(today: string) {
  const friday = addDays(today, ((5 - weekday(today) + 7) % 7) || 7)
  const monday = addDays(today, ((1 - weekday(today) + 7) % 7) || 7)
  return [...new Set([addDays(today, 1), friday, monday, addDays(today, 14)])].sort()
}

// A test needs a few days to gather evidence: the first offered date at least five days out.
export function defaultVerdictDate(today: string) {
  const choices = dateChoices(today)
  return choices.find((d) => d >= addDays(today, 5)) ?? choices[choices.length - 1]
}
