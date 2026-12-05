import { redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import { todayUtc } from '@/lib/http'
import { loadLedger } from '@/lib/ledger-server'
import { currentUser } from '@/lib/supabase/server'
import { Weekly } from './Weekly'

export default async function WeeklyPage() {
  const { supabase, user } = await currentUser()
  if (!user) redirect('/')
  const ledger = await loadLedger(supabase)
  return (
    <>
      <Header email={user.email} guest={!!user.is_anonymous} current="weekly" />
      <main className="page narrow">
        <div className="page-head">
          <h1>Weekly review</h1>
          <p className="muted">Close what reached its date: one promise or test at a time. A few minutes, no typing needed.</p>
        </div>
        <Weekly items={ledger.items} events={ledger.events} today={todayUtc()} reviewDay={ledger.reviewDay} />
      </main>
    </>
  )
}
