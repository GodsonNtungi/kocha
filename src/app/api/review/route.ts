import { isAdmin } from '@/lib/config'
import { fail, json, readBody } from '@/lib/http'
import { candidateIsA, hasCase } from '@/lib/review'
import { adminClient } from '@/lib/supabase/admin'
import { currentUser } from '@/lib/supabase/server'

export async function POST(req: Request) {
  const { user } = await currentUser()
  if (!user || !isAdmin(user.email)) return fail(404, 'Not found.')
  const body = await readBody(req)
  const caseId = body?.caseId
  const choice = body?.choice
  if (typeof caseId !== 'string' || !hasCase(caseId) || !['A', 'B', 'tie'].includes(choice as string)) {
    return fail(400, 'Bad vote.')
  }
  const aIsCandidate = candidateIsA(user.id, caseId)
  const winner = choice === 'tie' ? 'tie' : (choice === 'A') === aIsCandidate ? 'candidate' : 'baseline'
  const { error } = await adminClient()
    .from('review_votes')
    .upsert({ user_id: user.id, case_id: caseId, winner }, { onConflict: 'user_id,case_id' })
  if (error) return fail(500, 'Could not save the vote.')
  return json({ ok: true })
}
