import { afterEach, describe, expect, it } from 'vitest'
import { coachOnce, estimateUsage, offlineReply } from '@/lib/coach/turn'
import { costUsd } from '@/lib/llm/pricing'
import { fakeEmbedding, fakeProvider } from '@/lib/llm/fake'
import type { Provider } from '@/lib/llm/types'

afterEach(() => {
  delete process.env.OPENAI_PRICE_INPUT_PER_M
  delete process.env.OPENAI_PRICE_OUTPUT_PER_M
  delete process.env.OPENAI_MODEL
})

describe('cost', () => {
  it('prices known models per million tokens', () => {
    expect(costUsd([{ model: 'gpt-5.4-mini', inputTokens: 1_000_000, outputTokens: 1_000_000 }])).toBeCloseTo(5.25)
    expect(costUsd([{ model: 'text-embedding-3-small', inputTokens: 1_000_000, outputTokens: 0 }])).toBeCloseTo(0.02)
    expect(costUsd([{ model: 'fake-coach', inputTokens: 5000, outputTokens: 5000 }])).toBe(0)
  })
  it('prices unknown models high so caps err on the safe side, unless overridden', () => {
    expect(costUsd([{ model: 'mystery', inputTokens: 1_000_000, outputTokens: 0 }])).toBe(5)
    process.env.OPENAI_MODEL = 'mystery'
    process.env.OPENAI_PRICE_INPUT_PER_M = '1'
    process.env.OPENAI_PRICE_OUTPUT_PER_M = '2'
    expect(costUsd([{ model: 'mystery', inputTokens: 1_000_000, outputTokens: 1_000_000 }])).toBe(3)
  })
})

describe('offline provider', () => {
  it('makes normalised embeddings where related text is closer', () => {
    const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)
    const a = fakeEmbedding('solar fridge supplier quotes')
    const b = fakeEmbedding('which fridge supplier should I choose')
    const c = fakeEmbedding('hiring a marketing intern')
    expect(dot(a, a)).toBeCloseTo(1)
    expect(dot(a, b)).toBeGreaterThan(dot(a, c))
  })

  it('is deterministic', async () => {
    const run = () => coachOnce(fakeProvider(), { message: 'Everyone will definitely buy this.', today: '2026-12-05' })
    expect((await run()).text).toBe((await run()).text)
  })
})

describe('coach turn', () => {
  it('strips flattery from a sycophantic model and flags it', async () => {
    const base = fakeProvider()
    const flatterer: Provider = {
      ...base,
      async *streamChat() {
        yield 'What a brilliant idea! '
        yield 'Who has paid you so far?'
        return { model: 'x', inputTokens: 1, outputTokens: 1 }
      },
    }
    const r = await coachOnce(flatterer, { message: 'My idea', today: '2026-12-05' })
    expect(r.text).toBe('Who has paid you so far?')
    expect(r.flags).toContain('flattery_stripped')
  })

  it('offline reply lists open commitments', () => {
    const text = offlineReply([{ kind: 'commitment', content: 'Call 5 schools', state: 'open' }])
    expect(text).toMatch(/spending limit/)
    expect(text).toContain('- Call 5 schools')
  })
})

describe('usage when the provider reports none', () => {
  it('estimates tokens from text length', async () => {
    const silent: Provider = {
      ...fakeProvider(),
      async *streamChat() {
        yield 'Who has paid you so far?'
        return { model: 'x', inputTokens: 0, outputTokens: 0 }
      },
    }
    const r = await coachOnce(silent, { message: 'My idea', today: '2026-12-05' })
    const chat = r.usages.at(-1)!
    expect(chat.outputTokens).toBe(Math.ceil('Who has paid you so far?'.length / 4))
    expect(chat.inputTokens).toBeGreaterThan(100)
  })

  it('estimateUsage counts prompt and reply characters', () => {
    expect(estimateUsage('m', [{ role: 'user', content: 'x'.repeat(40) }], 'y'.repeat(9))).toEqual({ model: 'm', inputTokens: 10, outputTokens: 3 })
  })
})
