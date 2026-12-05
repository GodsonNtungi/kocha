import { redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import type { MemoryItem } from '@/lib/coach/types'
import { todayUtc } from '@/lib/http'
import { getProvider } from '@/lib/llm'
import { currentUser } from '@/lib/supabase/server'
import { Chat } from './Chat'

export default async function ChatPage({ searchParams }: PageProps<'/chat'>) {
  const { supabase, user } = await currentUser()
  if (!user) redirect('/')
  const fresh = (await searchParams).new === '1'

  const { data: convo } = fresh
    ? { data: null }
    : await supabase.from('conversations').select('id').order('created_at', { ascending: false }).limit(1).maybeSingle()
  const [{ data: messages }, { data: table }, { count: pending }] = await Promise.all([
    convo
      ? supabase.from('messages').select('id, role, content').eq('conversation_id', convo.id).order('created_at').limit(100)
      : Promise.resolve({ data: [] }),
    supabase
      .from('memories')
      .select('id, kind, content, state, due_date')
      .eq('status', 'active')
      .or('and(kind.eq.commitment,state.eq.open),and(kind.eq.assumption,state.eq.unverified)')
      .order('created_at'),
    supabase.from('memories').select('id', { count: 'exact', head: true }).eq('status', 'proposed'),
  ])

  return (
    <>
      <Header email={user.email} guest={!!user.is_anonymous} current="chat" />
      <main className="page">
        <Chat
          key={convo?.id ?? 'new'}
          conversationId={convo?.id ?? null}
          initialMessages={(messages ?? []) as { id: string; role: 'user' | 'assistant'; content: string }[]}
          initialTable={(table ?? []) as MemoryItem[]}
          pending={pending ?? 0}
          offlineCoach={getProvider().name === 'fake'}
          today={todayUtc()}
        />
      </main>
    </>
  )
}
