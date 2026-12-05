import 'server-only'
import { cleanText, looksLikeInjection } from './coach/guard'
import { STATES, type Kind } from './coach/types'
import { limits } from './config'

export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v))

function text(v: unknown) {
  if (typeof v !== 'string' || v.length > limits.memoryChars) return null
  return cleanText(v, limits.memoryChars) || null
}

// Validates a memory patch from the browser. Returns null when invalid.
export function parsePatch(body: Record<string, unknown>, kind: Kind) {
  const patch: Record<string, unknown> = {}
  if (body.content !== undefined) {
    const content = text(body.content)
    if (!content) return null
    patch.content = content
  }
  if (body.state !== undefined) {
    if (!STATES[kind]?.includes(body.state as string)) return null
    patch.state = body.state
  }
  if (body.due_date !== undefined) {
    if (kind !== 'commitment' && kind !== 'assumption') return null
    if (body.due_date !== null && !isDate(body.due_date)) return null
    patch.due_date = body.due_date
  }
  if (body.test_plan !== undefined) {
    if (kind !== 'assumption') return null
    if (body.test_plan === null) patch.test_plan = null
    else {
      const plan = text(body.test_plan)
      // the plan goes back into the coach prompt, so it gets the same check as a proposal
      if (!plan || looksLikeInjection(plan)) return null
      patch.test_plan = plan
    }
  }
  if (body.approve === true) patch.status = 'active'
  return patch
}

const REASONS = ['no_time', 'awkward', 'not_important', 'other'] as const
const VERDICTS = ['kept', 'partly', 'missed'] as const
type Verdict = (typeof VERDICTS)[number]
type Reason = (typeof REASONS)[number]

export type EventInput =
  | { type: 'evidence'; stance: 'for' | 'against'; note: string }
  | { type: 'review'; verdict: Verdict; reason: Reason | null; next: 'close' | 'retry' | 'drop'; due_date: string | null }

// Validates a new evidence line (guesses) or a review answer (promises). Returns null when invalid.
export function parseEvent(body: Record<string, unknown>, kind: Kind): EventInput | null {
  if (body.type === 'evidence') {
    if (kind !== 'assumption' || (body.stance !== 'for' && body.stance !== 'against')) return null
    const note = text(body.note)
    if (!note || looksLikeInjection(note)) return null
    return { type: 'evidence', stance: body.stance, note }
  }
  if (body.type === 'review') {
    if (kind !== 'commitment' || !VERDICTS.includes(body.verdict as Verdict)) return null
    const verdict = body.verdict as Verdict
    if (body.reason != null && !REASONS.includes(body.reason as Reason)) return null
    // kept closes the promise; partly or missed means try again on a new date, or drop it
    const next = verdict === 'kept' ? 'close' : body.next
    if (next !== 'close' && next !== 'retry' && next !== 'drop') return null
    if (verdict !== 'kept' && next === 'close') return null
    if (next === 'retry' && !isDate(body.due_date)) return null
    return {
      type: 'review',
      verdict,
      reason: verdict === 'kept' ? null : ((body.reason as Reason | undefined) ?? null),
      next,
      due_date: next === 'retry' ? (body.due_date as string) : null,
    }
  }
  return null
}
