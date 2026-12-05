import { fail, json, readBody } from '@/lib/http'
import { adminClient } from '@/lib/supabase/admin'
import { currentUser } from '@/lib/supabase/server'

export async function DELETE(req: Request) {
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  const body = await readBody(req)
  if (body?.confirm !== 'DELETE') return fail(400, 'Type DELETE to confirm.')
  // every table cascades from auth.users, so this removes all of the user's data
  const { error } = await adminClient().auth.admin.deleteUser(user.id)
  if (error) return fail(500, 'Could not delete the account.')
  await supabase.auth.signOut()
  return json({ deleted: true })
}
