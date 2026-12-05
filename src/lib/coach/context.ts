import type { SupabaseClient } from '@supabase/supabase-js'
import type { Provider, Usage } from '../llm/types'
import type { MemoryItem } from './types'

export type Known = MemoryItem & { status: string }

// Both loaders use the founder's own RLS-scoped client. Shared by the chat route and the leakage evals.
// all: every row, only for de-duplicating proposals. active: approved rows, the only ones a prompt may see.
export async function loadKnown(supabase: SupabaseClient) {
  const { data } = await supabase
    .from('memories')
    .select('id, kind, content, state, due_date, test_plan, status')
    .order('created_at', { ascending: false })
    .limit(200)
  const all = (data ?? []) as Known[]
  const active = all.filter((m) => m.status === 'active')
  return { all, active, memories: active.filter((m) => m.kind !== 'note') }
}

export async function loadRelated(supabase: SupabaseClient, provider: Provider, message: string) {
  try {
    const { vector, usage } = await provider.embed(message)
    const { data } = await supabase.rpc('match_memories', { query_embedding: JSON.stringify(vector), match_count: 5 })
    const related = ((data ?? []) as (MemoryItem & { similarity: number })[]).filter((m) => m.similarity > 0.25)
    return { related: related as MemoryItem[], usage: usage as Usage | null }
  } catch {
    return { related: [] as MemoryItem[], usage: null }
  }
}
