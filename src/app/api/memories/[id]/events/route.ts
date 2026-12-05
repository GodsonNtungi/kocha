import type { Kind } from '@/lib/coach/types'
import { fail, isUuid, json, readBody } from '@/lib/http'
import { LEDGER_EVENT_COLUMNS, LEDGER_MEMORY_COLUMNS } from '@/lib/ledger'
import { parseEvent } from '@/lib/memory-api'
import { adminClient } from '@/lib/supabase/admin'
import { currentUser } from '@/lib/supabase/server'

type Ctx = { params: Promise<{ id: string }> }

const NEXT_STATE = { close: 'done', drop: 'dropped', retry: 'open' } as const

// Adds evidence to a guess, or records a review answer on a promise and applies it.
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  if (!isUuid(id)) return fail(404, 'Not found.')
  const body = await readBody(req)
  if (!body) return fail(400, 'Bad request.')

  // the founder's own client proves ownership; only approved memories have a ledger
  const { data: row } = await supabase.from('memories').select('kind, state, status').eq('id', id).maybeSingle()
  if (!row || row.status !== 'active') return fail(404, 'Not found.')
  const input = parseEvent(body, row.kind as Kind)
  if (!input) return fail(400, 'Nothing valid to save.')

  const db = adminClient()
  const now = new Date().toISOString()
  const events: Record<string, unknown>[] = []
  const patch: Record<string, unknown> = { updated_at: now }
  if (input.type === 'evidence') {
    events.push({ type: 'evidence', stance: input.stance, note: input.note })
  } else {
    if (row.state !== 'open') return fail(409, 'This promise is already closed.')
    events.push({ type: 'review', verdict: input.verdict, reason: input.reason })
    const state = NEXT_STATE[input.next]
    if (state !== row.state) {
      patch.state = state
      events.push({ type: 'state', from_state: row.state, to_state: state })
    }
    if (input.due_date) patch.due_date = input.due_date
  }

  const { data: memory, error } = await db
    .from('memories')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select(LEDGER_MEMORY_COLUMNS)
    .maybeSingle()
  if (error || !memory) return fail(400, 'Could not save that.')
  const { data: saved, error: evError } = await db
    .from('memory_events')
    .insert(events.map((e) => ({ ...e, memory_id: id, user_id: user.id })))
    .select(LEDGER_EVENT_COLUMNS)
  if (evError) return fail(400, 'Could not save that.')
  return json({ memory, events: saved }, 201)
}
