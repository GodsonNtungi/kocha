import { redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import { todayUtc } from '@/lib/http'
import { currentUser } from '@/lib/supabase/server'
import { MemoryManager, type Row } from './MemoryManager'

export default async function MemoryPage() {
  const { supabase, user } = await currentUser()
  if (!user) redirect('/')
  const [{ data: rows }, { data: profile }] = await Promise.all([
    supabase.from('memories').select('id, kind, content, status, state, due_date, test_plan, created_at').order('created_at'),
    supabase.from('profiles').select('retention_days, review_day').maybeSingle(),
  ])
  return (
    <>
      <Header email={user.email} guest={!!user.is_anonymous} current="memory" />
      <main className="page narrow">
        <div className="page-head">
          <h1>What Kocha remembers</h1>
          <p className="muted">
            Only what you approved is used in coaching. Edit or delete anything here. Kocha never sees other people&apos;s
            memories and nobody else sees yours.
          </p>
        </div>
        <MemoryManager initial={(rows ?? []) as Row[]} retention={profile?.retention_days ?? null} reviewDay={profile?.review_day ?? 0} email={user.email ?? ''} today={todayUtc()} />
      </main>
    </>
  )
}
