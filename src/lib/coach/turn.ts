import type { ChatMessage, Provider, Usage } from '../llm/types'
import { analyze, type Analysis } from './analyze'
import { guardStream } from './guard'
import { buildMessages, type PromptVariant } from './prompt'
import type { MemoryItem } from './types'

export async function* reply(
  provider: Provider,
  messages: ChatMessage[],
  maxTokens: number,
): AsyncGenerator<string, { usage: Usage; flags: string[] }> {
  const flags: string[] = []
  let usage: Usage = { model: provider.chatModel, inputTokens: 0, outputTokens: 0 }
  const source = provider.streamChat(messages, { maxTokens })
  let text = ''
  async function* capture() {
    usage = yield* source
  }
  for await (const chunk of guardStream(capture(), () => flags.push('flattery_stripped'))) {
    text += chunk
    yield chunk
  }
  if (!usage.outputTokens) usage = estimateUsage(provider.chatModel, messages, text)
  return { usage, flags }
}

// For when the provider reports no usage, for example after an aborted or failed stream.
export function estimateUsage(model: string, messages: ChatMessage[], text: string): Usage {
  const chars = messages.reduce((n, m) => n + m.content.length, 0)
  return { model, inputTokens: Math.ceil(chars / 4), outputTokens: Math.ceil(text.length / 4) }
}

export function offlineReply(memories: MemoryItem[]) {
  const open = memories.filter((m) => m.kind === 'commitment' && m.state === 'open').slice(0, 3)
  const list = open.length ? `\n\nYour open commitments:\n${open.map((m) => `- ${m.content}`).join('\n')}` : ''
  return `Kocha has reached today's spending limit, so live coaching is paused until midnight UTC. Your memory is safe and you can still review it.${list}\n\nWhile you wait: which one thing can you finish today?`
}

export type CoachInput = {
  message: string
  history?: { role: 'user' | 'assistant'; content: string }[]
  memories?: MemoryItem[]
  related?: MemoryItem[]
  today: string
  variant?: PromptVariant
}

// Whole turn without the database: used by evals and tests.
export async function coachOnce(provider: Provider, input: CoachInput) {
  const memories = input.memories ?? []
  const analysis: Analysis = await analyze(provider, input.message, memories, input.today)
  const messages = buildMessages({
    today: input.today,
    memories,
    related: input.related ?? [],
    notes: { pushback: analysis.pushback, injection_suspected: analysis.injection_suspected },
    history: input.history ?? [],
    message: input.message,
    variant: input.variant,
  })
  let text = ''
  const gen = reply(provider, messages, 900)
  let step = await gen.next()
  while (!step.done) {
    text += step.value
    step = await gen.next()
  }
  return {
    text,
    analysis,
    messages,
    flags: step.value.flags,
    usages: [analysis.usage, step.value.usage].filter((u): u is Usage => !!u),
  }
}
