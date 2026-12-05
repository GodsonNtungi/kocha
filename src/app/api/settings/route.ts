import { fail, json, readBody } from '@/lib/http'
import { currentUser } from '@/lib/supabase/server'

const ALLOWED = [null, 7, 30, 90, 365]

export async function PUT(req: Request) {
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  const body = await readBody(req)
  const days = body?.retention_days
  if (!ALLOWED.includes(days as number | null)) return fail(400, 'Pick a valid retention period.')
  const { error } = await supabase
    .from('profiles')
    .upsert({ user_id: user.id, retention_days: days, updated_at: new Date().toISOString() })
  if (error) return fail(500, 'Could not save.')
  if (typeof days === 'number') {
    // apply now; the hourly database job keeps it applied
    const cutoff = new Date(Date.now() - days * 86400000).toISOString()
    await supabase.from('memories').delete().eq('user_id', user.id).lt('created_at', cutoff)
    await supabase.from('messages').delete().eq('user_id', user.id).lt('created_at', cutoff)
  }
  return json({ retention_days: days })
}
