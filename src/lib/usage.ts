import 'server-only'
import { limits } from './config'
import { costUsd, sumUsage } from './llm/pricing'
import type { Usage } from './llm/types'
import { adminClient } from './supabase/admin'

export async function finishTurn(eventId: number, model: string, usages: Usage[], flags: string[]) {
  const { inputTokens, outputTokens } = sumUsage(usages)
  await adminClient()
    .from('usage_events')
    .update({ model, input_tokens: inputTokens, output_tokens: outputTokens, cost_usd: costUsd(usages), flags })
    .eq('id', eventId)
}

// Reserves an embedding call within the per-user caps. Returns null when a cap is reached.
export async function beginEmbed(userId: string): Promise<number | null> {
  const { data, error } = await adminClient().rpc('begin_embed', {
    p_user: userId,
    p_per_minute: limits.embedPerMinute,
    p_daily_cap: limits.embedDaily,
    p_budget: limits.dailyBudgetUsd,
  })
  return error ? null : (data as number | null)
}

export async function finishEmbed(eventId: number, usage: Usage) {
  await adminClient()
    .from('usage_events')
    .update({ model: usage.model, input_tokens: usage.inputTokens, cost_usd: costUsd([usage]) })
    .eq('id', eventId)
}
