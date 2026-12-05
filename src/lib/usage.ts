import 'server-only'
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

export async function logEmbed(userId: string, usage: Usage) {
  await adminClient().from('usage_events').insert({
    user_id: userId,
    kind: 'embed',
    model: usage.model,
    input_tokens: usage.inputTokens,
    cost_usd: costUsd([usage]),
  })
}
