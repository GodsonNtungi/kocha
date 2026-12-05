import OpenAI from 'openai'
import type { ChatMessage, Provider, Usage } from './types'
import { EMBED_DIMS } from './types'

export function openaiProvider(apiKey: string): Provider {
  const client = new OpenAI({ apiKey, timeout: 60_000, maxRetries: 1 })
  const chatModel = process.env.OPENAI_MODEL || 'gpt-5.4-mini'
  const embedModel = process.env.OPENAI_EMBED_MODEL || 'text-embedding-3-small'
  const effort = process.env.OPENAI_REASONING_EFFORT ?? 'low'
  const reasoning = effort ? { reasoning_effort: effort as OpenAI.ReasoningEffort } : {}

  return {
    name: 'openai',
    chatModel,
    async *streamChat(messages: ChatMessage[], { maxTokens }) {
      const stream = await client.chat.completions.create({
        model: chatModel,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        max_completion_tokens: maxTokens,
        ...reasoning,
      })
      const usage: Usage = { model: chatModel, inputTokens: 0, outputTokens: 0 }
      for await (const chunk of stream) {
        const text = chunk.choices[0]?.delta?.content
        if (text) yield text
        if (chunk.usage) {
          usage.inputTokens = chunk.usage.prompt_tokens
          usage.outputTokens = chunk.usage.completion_tokens
        }
      }
      return usage
    },
    async json(messages, { maxTokens, model }) {
      const m = model || chatModel
      const res = await client.chat.completions.create({
        model: m,
        messages,
        response_format: { type: 'json_object' },
        max_completion_tokens: maxTokens,
        ...reasoning,
      })
      const text = res.choices[0]?.message?.content ?? '{}'
      let data: unknown = {}
      try {
        data = JSON.parse(text)
      } catch {
        data = {}
      }
      return {
        data,
        usage: { model: m, inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 },
      }
    },
    async embed(text) {
      const res = await client.embeddings.create({ model: embedModel, input: text, dimensions: EMBED_DIMS })
      return {
        vector: res.data[0].embedding,
        usage: { model: embedModel, inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: 0 },
      }
    },
  }
}
