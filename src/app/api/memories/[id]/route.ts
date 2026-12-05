import type { Kind } from '@/lib/coach/types'
import { LEDGER_EVENT_COLUMNS } from '@/lib/ledger'
import { fail, isUuid, json, readBody } from '@/lib/http'
import { getProvider } from '@/lib/llm'
import { parsePatch } from '@/lib/memory-api'
import { currentUser } from '@/lib/supabase/server'
import { beginEmbed, finishEmbed } from '@/lib/usage'
import { adminClient } from '@/lib/supabase/admin'

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  if (!isUuid(id)) return fail(404, 'Not found.')
  const body = await readBody(req)
  if (!body) return fail(400, 'Bad request.')

  const { data: row } = await supabase.from('memories').select('kind, content, status, state').eq('id', id).maybeSingle()
  if (!row) return fail(404, 'Not found.')
  const patch = parsePatch(body, row.kind as Kind)
  if (!patch || !Object.keys(patch).length) return fail(400, 'Nothing valid to change.')

  const content = (patch.content as string | undefined) ?? row.content
  const active = patch.status === 'active' || row.status === 'active'
  if (active && (patch.content !== undefined || row.status !== 'active')) {
    const eventId = await beginEmbed(user.id)
    if (eventId) {
      const { vector, usage } = await getProvider().embed(content)
      patch.embedding = JSON.stringify(vector)
      await finishEmbed(eventId, usage)
    } else {
      // over a cap: save anyway; the memory still counts, it just is not found by similarity search
      patch.embedding = null
    }
  }
  patch.updated_at = new Date().toISOString()
  // ownership was checked above with the founder's own client; the writes are scoped to them too
  const db = adminClient()
  const { data, error } = await db
    .from('memories')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id, kind, content, status, state, due_date, test_plan, closed_at, created_at, updated_at')
    .maybeSingle()
  if (error) return fail(400, 'Could not save that change.')
  if (!data) return fail(404, 'Not found.')
  let event = null
  if (patch.state !== undefined && patch.state !== row.state && data.status === 'active') {
    const res = await db
      .from('memory_events')
      .insert({ memory_id: id, user_id: user.id, type: 'state', from_state: row.state, to_state: patch.state })
      .select(LEDGER_EVENT_COLUMNS)
      .single()
    event = res.data
  }
  return json({ ...data, event })
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  if (!isUuid(id)) return fail(404, 'Not found.')
  const { data } = await supabase.from('memories').delete().eq('id', id).select('id')
  if (!data?.length) return fail(404, 'Not found.')
  return json({ deleted: 1 })
}
