import { fail, json } from '@/lib/http'
import { currentUser } from '@/lib/supabase/server'

export async function DELETE() {
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  const { data, error } = await supabase.from('memories').delete().eq('user_id', user.id).select('id')
  if (error) return fail(500, 'Could not delete.')
  return json({ deleted: data.length })
}
