import type { Usage } from './types'

// USD per million tokens [input, output]. Source: OpenAI model pages.
const PRICES: Record<string, [number, number]> = {
  'gpt-5.4-mini': [0.75, 4.5],
  'gpt-5-mini': [0.25, 2.0],
  'gpt-4.1-mini': [0.4, 1.6],
  'text-embedding-3-small': [0.02, 0],
  fake: [0, 0],
}
// ponytail: unknown models are priced high on purpose so caps err on the safe side
const UNKNOWN: [number, number] = [5, 20]

function priceFor(model: string): [number, number] {
  const envIn = Number(process.env.OPENAI_PRICE_INPUT_PER_M)
  const envOut = Number(process.env.OPENAI_PRICE_OUTPUT_PER_M)
  if (model === process.env.OPENAI_MODEL && envIn > 0 && envOut > 0) return [envIn, envOut]
  if (model.startsWith('fake')) return PRICES.fake
  return PRICES[model] ?? PRICES[model.replace(/-\d{4}-\d{2}-\d{2}$/, '')] ?? UNKNOWN
}

export function costUsd(usages: Usage[]): number {
  return usages.reduce((sum, u) => {
    const [pin, pout] = priceFor(u.model)
    return sum + (u.inputTokens * pin + u.outputTokens * pout) / 1_000_000
  }, 0)
}

export function sumUsage(usages: Usage[]) {
  return {
    inputTokens: usages.reduce((s, u) => s + u.inputTokens, 0),
    outputTokens: usages.reduce((s, u) => s + u.outputTokens, 0),
  }
}
