import { fail, todayUtc } from '@/lib/http'
import { LEDGER_EVENT_COLUMNS } from '@/lib/ledger'
import { currentUser } from '@/lib/supabase/server'

export async function GET() {
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')
  const [profile, memories, events, conversations, messages, usage] = await Promise.all([
    supabase.from('profiles').select('retention_days, review_day, updated_at').maybeSingle(),
    supabase.from('memories').select('id, kind, content, status, state, due_date, test_plan, closed_at, created_at, updated_at').order('created_at'),
    supabase.from('memory_events').select(LEDGER_EVENT_COLUMNS).order('created_at'),
    supabase.from('conversations').select('id, created_at').order('created_at'),
    supabase.from('messages').select('id, conversation_id, role, content, created_at').order('created_at'),
    supabase.from('usage_events').select('kind, model, input_tokens, output_tokens, cost_usd, mode, created_at').order('created_at'),
  ])
  const body = {
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email },
    settings: profile.data ?? { retention_days: null, review_day: 0 },
    memories: (memories.data ?? []).map((m) => ({ ...m, events: (events.data ?? []).filter((e) => e.memory_id === m.id) })),
    conversations: (conversations.data ?? []).map((c) => ({
      ...c,
      messages: (messages.data ?? []).filter((m) => m.conversation_id === c.id),
    })),
    usage: usage.data ?? [],
  }
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      'content-type': 'application/json',
      'content-disposition': `attachment; filename="kocha-export-${todayUtc()}.json"`,
      'cache-control': 'no-store',
    },
  })
}
