import { fail, json, readBody } from '@/lib/http'
import { currentUser } from '@/lib/supabase/server'

const ALLOWED = [null, 7, 30, 90, 365]

export async function PUT(req: Request) {
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  const body = await readBody(req)
  if (!body) return fail(400, 'Bad request.')
  const row: Record<string, unknown> = { user_id: user.id, updated_at: new Date().toISOString() }
  const days = body.retention_days
  if (days !== undefined) {
    if (!ALLOWED.includes(days as number | null)) return fail(400, 'Pick a valid retention period.')
    row.retention_days = days
  }
  if (body.review_day !== undefined) {
    if (!Number.isInteger(body.review_day) || (body.review_day as number) < 0 || (body.review_day as number) > 6) return fail(400, 'Pick a day of the week.')
    row.review_day = body.review_day
  }
  if (Object.keys(row).length === 2) return fail(400, 'Nothing to change.')
  const { error } = await supabase.from('profiles').upsert(row)
  if (error) return fail(500, 'Could not save.')
  if (typeof days === 'number') {
    // apply now; the hourly database job keeps it applied
    const cutoff = new Date(Date.now() - days * 86400000).toISOString()
    await supabase.from('memories').delete().eq('user_id', user.id).lt('updated_at', cutoff)
    await supabase.from('memory_events').delete().eq('user_id', user.id).lt('created_at', cutoff)
    await supabase.from('messages').delete().eq('user_id', user.id).lt('created_at', cutoff)
    const { data: old } = await supabase.from('conversations').select('id').lt('created_at', cutoff)
    const ids = (old ?? []).map((c) => c.id as string)
    if (ids.length) {
      const { data: used } = await supabase.from('messages').select('conversation_id').in('conversation_id', ids)
      const keep = new Set((used ?? []).map((m) => m.conversation_id as string))
      const empty = ids.filter((id) => !keep.has(id))
      if (empty.length) await supabase.from('conversations').delete().in('id', empty)
    }
  }
  return json({ retention_days: row.retention_days, review_day: row.review_day })
}
