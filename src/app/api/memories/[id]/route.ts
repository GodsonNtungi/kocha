import type { Kind } from '@/lib/coach/types'
import { fail, isUuid, json, readBody } from '@/lib/http'
import { getProvider } from '@/lib/llm'
import { parsePatch } from '@/lib/memory-api'
import { currentUser } from '@/lib/supabase/server'
import { logEmbed } from '@/lib/usage'

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  if (!isUuid(id)) return fail(404, 'Not found.')
  const body = await readBody(req)
  if (!body) return fail(400, 'Bad request.')

  const { data: row } = await supabase.from('memories').select('kind, content, status').eq('id', id).maybeSingle()
  if (!row) return fail(404, 'Not found.')
  const patch = parsePatch(body, row.kind as Kind)
  if (!patch || !Object.keys(patch).length) return fail(400, 'Nothing valid to change.')

  const content = (patch.content as string | undefined) ?? row.content
  const active = patch.status === 'active' || row.status === 'active'
  if (active && (patch.content !== undefined || row.status !== 'active')) {
    const { vector, usage } = await getProvider().embed(content)
    patch.embedding = JSON.stringify(vector)
    await logEmbed(user.id, usage)
  }
  patch.updated_at = new Date().toISOString()
  const { data, error } = await supabase
    .from('memories')
    .update(patch)
    .eq('id', id)
    .select('id, kind, content, status, state, due_date, created_at, updated_at')
    .maybeSingle()
  if (error) return fail(400, 'Could not save that change.')
  if (!data) return fail(404, 'Not found.')
  return json(data)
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
