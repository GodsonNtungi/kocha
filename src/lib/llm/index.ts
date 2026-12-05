import { fakeProvider } from './fake'
import { openaiProvider } from './openai'
import type { Provider } from './types'

export function getProvider(): Provider {
  const choice = process.env.LLM_PROVIDER
  const key = process.env.OPENAI_API_KEY
  if (choice === 'fake' || (!choice && !key)) return fakeProvider()
  if (!key) throw new Error('LLM_PROVIDER=openai needs OPENAI_API_KEY')
  return openaiProvider(key)
}

export type { Provider, ChatMessage, Usage } from './types'
