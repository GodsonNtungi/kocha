import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { LEDGER_EVENT_COLUMNS, LEDGER_MEMORY_COLUMNS, type LedgerEvent, type LedgerMemory } from './ledger'

// Approved promises and guesses with their events, read with the founder's own client (RLS applies).
export async function loadLedger(supabase: SupabaseClient) {
  const [{ data: items }, { data: events }, { data: profile }] = await Promise.all([
    supabase
      .from('memories')
      .select(LEDGER_MEMORY_COLUMNS)
      .eq('status', 'active')
      .in('kind', ['commitment', 'assumption'])
      .order('created_at')
      .limit(300),
    supabase.from('memory_events').select(LEDGER_EVENT_COLUMNS).order('created_at', { ascending: false }).limit(1000),
    supabase.from('profiles').select('review_day').maybeSingle(),
  ])
  return {
    items: (items ?? []) as LedgerMemory[],
    events: (events ?? []) as LedgerEvent[],
    reviewDay: (profile?.review_day as number | undefined) ?? 0,
  }
}
