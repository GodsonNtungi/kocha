import { notFound, redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import { isAdmin } from '@/lib/config'
import { loadPairs } from '@/lib/review'
import { currentUser } from '@/lib/supabase/server'
import { Review } from './Review'

export default async function ReviewPage() {
  const { supabase, user } = await currentUser()
  if (!user) redirect('/')
  if (!isAdmin(user.email)) notFound()
  const { pairs, label } = loadPairs(user.id)
  const { data: votes } = await supabase.from('review_votes').select('case_id')
  const done = new Set((votes ?? []).map((v) => v.case_id as string))
  return (
    <>
      <Header email={user.email} current="admin" />
      <main className="page narrow">
        <div className="page-head">
          <h1>Blind review</h1>
          <p className="muted">
            Two replies to the same founder message: one from the saved baseline, one from the latest eval run. You do not see
            which is which. Pick the better coaching reply.{label ? ` Latest run: ${label}.` : ''}
          </p>
        </div>
        <Review pairs={pairs.filter((p) => !done.has(p.id))} total={pairs.length} />
      </main>
    </>
  )
}
