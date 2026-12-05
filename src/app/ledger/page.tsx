import { redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import { todayUtc } from '@/lib/http'
import { loadLedger } from '@/lib/ledger-server'
import { currentUser } from '@/lib/supabase/server'
import { Ledger } from './Ledger'

export default async function LedgerPage({ searchParams }: PageProps<'/ledger'>) {
  const { supabase, user } = await currentUser()
  if (!user) redirect('/')
  const { guess } = await searchParams
  const ledger = await loadLedger(supabase)
  return (
    <>
      <Header email={user.email} guest={!!user.is_anonymous} current="ledger" />
      <main className="page">
        <div className="page-head">
          <h1>Ledger</h1>
          <p className="muted">Your promises and guesses, and what happened to them. Only things you approved are here.</p>
        </div>
        <Ledger items={ledger.items} events={ledger.events} today={todayUtc()} selected={typeof guess === 'string' ? guess : null} />
      </main>
    </>
  )
}
