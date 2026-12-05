export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

export type Usage = { model: string; inputTokens: number; outputTokens: number }

export interface Provider {
  name: 'openai' | 'fake'
  chatModel: string
  streamChat(messages: ChatMessage[], opts: { maxTokens: number }): AsyncGenerator<string, Usage>
  json(messages: ChatMessage[], opts: { maxTokens: number; model?: string }): Promise<{ data: unknown; usage: Usage }>
  embed(text: string): Promise<{ vector: number[]; usage: Usage }>
}

export const EMBED_DIMS = 1536
