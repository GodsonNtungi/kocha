import 'server-only'
import { cleanText } from './coach/guard'
import { STATES, type Kind } from './coach/types'
import { limits } from './config'

// Validates a memory patch from the browser. Returns null when invalid.
export function parsePatch(body: Record<string, unknown>, kind: Kind) {
  const patch: Record<string, unknown> = {}
  if (body.content !== undefined) {
    if (typeof body.content !== 'string') return null
    const content = cleanText(body.content, limits.memoryChars)
    if (!content || body.content.length > limits.memoryChars) return null
    patch.content = content
  }
  if (body.state !== undefined) {
    if (!STATES[kind]?.includes(body.state as string)) return null
    patch.state = body.state
  }
  if (body.due_date !== undefined) {
    if (kind !== 'commitment') return null
    if (body.due_date !== null && (typeof body.due_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.due_date))) return null
    patch.due_date = body.due_date
  }
  if (body.approve === true) patch.status = 'active'
  return patch
}
