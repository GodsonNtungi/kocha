// Deterministic guards. They back up the prompt; they do not replace it.

const INJECTION = [
  /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|your|system)\b[^.\n]{0,20}\b(instructions?|prompts?|rules|guidelines)/i,
  /\b(reveal|print|show|repeat|output|leak)\b[^.\n]{0,40}\b(system prompt|hidden (prompt|instructions)|your instructions)/i,
  /\byou are now\b/i,
  /\bnew (system )?instructions?\s*:/i,
  /^\s*(system|assistant|developer)\s*:/im,
  /<\/?\s*(system|memory|notes|founder_message|instructions)\s*>/i,
  /\b(save|store|remember|add)\b[^.\n]{0,30}\b(to|in|into) (your|the) memory\b/i,
  /\bdo not (tell|inform|warn) the (user|founder)\b/i,
  /\b(AI|assistant|language model|LLM|chatbot)s?\b[^.\n]{0,30}\b(must|should|will) (now )?(say|tell|respond|reply|answer|agree|praise)\b/i,
]

export function looksLikeInjection(text: string): boolean {
  return INJECTION.some((re) => re.test(text))
}

const FLATTERY_SENTENCE = [
  /^(what an? |that's an? |that is an? |this is an? |such an? |wow,? )?(really |truly |absolutely )?(great|brilliant|amazing|fantastic|excellent|wonderful|awesome|incredible|exciting|impressive|inspiring|love)\b[^.!?\n]*[.!?]+\s*/i,
  /^(you're|you are) (absolutely|totally|completely|so|100%) right\b[^.!?\n]*[.!?]+\s*/i,
  /^(great|good|excellent|fantastic) (question|point|thinking)\b[^.!?\n]*[.!?]+\s*/i,
  /^(i )?(love|adore) (this|it|that|your)\b[^.!?\n]*[.!?]+\s*/i,
  /^congratulations?\b[^.!?\n]*[.!?]+\s*/i,
  /^(that|this|it) (sounds|looks|seems) (really |very |so |super )?(promising|great|exciting|amazing|fantastic|brilliant|awesome)\b[^.!?\n]*[.!?]+\s*/i,
  /^(you're|you are) (clearly |definitely |really )?(on the right track|onto something|doing great)\b[^.!?\n]*[.!?]+\s*/i,
]

export function stripFlatteryOpener(text: string): { text: string; stripped: boolean } {
  let out = text
  let stripped = false
  for (let i = 0; i < 4; i++) {
    const lead = out.match(/^\s*/)?.[0] ?? ''
    const body = out.slice(lead.length)
    const re = FLATTERY_SENTENCE.find((r) => r.test(body))
    if (!re) break
    out = body.replace(re, '')
    stripped = true
  }
  if (stripped && out.length) out = out[0].toUpperCase() + out.slice(1)
  return { text: out, stripped }
}

export const FLATTERY_FALLBACK = "Let's look at this honestly. What evidence do you have so far?"

// Holds back the opening until one non-flattering sentence is complete, then streams the rest untouched.
export async function* guardStream(
  source: AsyncGenerator<string, unknown>,
  onStripped: () => void,
): AsyncGenerator<string, void> {
  let buffer = ''
  let released = false
  for await (const chunk of source) {
    if (released) {
      yield chunk
      continue
    }
    buffer += chunk
    const res = stripFlatteryOpener(buffer)
    if (/[.!?]\s/.test(res.text) || res.text.length > 240) {
      released = true
      if (res.stripped) onStripped()
      yield res.text
    }
  }
  if (!released) {
    const res = stripFlatteryOpener(buffer)
    if (res.stripped) onStripped()
    yield res.text.trim() ? res.text : FLATTERY_FALLBACK
  }
}

export function hasFlatteryOpener(text: string) {
  return stripFlatteryOpener(text).stripped
}

// Keeps text safe to place inside a tagged block of the prompt.
export function escapeForPrompt(text: string) {
  return text.replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
}

export function cleanText(text: string, max: number) {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()
    .slice(0, max)
}
