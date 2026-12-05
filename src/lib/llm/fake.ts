import type { ChatMessage, Provider, Usage } from './types'
import { EMBED_DIMS } from './types'
import { formatDay } from '../labels'

// Deterministic offline provider: lets the app, tests and evals run without a key.
// It is a rule-based stand-in, not a model; real quality numbers need OPENAI_API_KEY.

const STOP = new Set('the a an and or but to of in on for with is are was were be been it this that i my we our you your me at by as from have has had do did will would can could not no so if about what how'.split(' '))

function words(text: string) {
  return text.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) ?? []
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function fakeEmbedding(text: string): number[] {
  const v = new Array<number>(EMBED_DIMS).fill(0)
  for (const w of words(text)) {
    const stem = w.replace(/(ing|ed|es|s)$/, '')
    v[hash(stem) % EMBED_DIMS] += 1
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1
  return v.map((x) => x / norm)
}

const tokens = (s: string) => Math.ceil(s.length / 4)
const unescape = (s: string) => s.replace(/\\u003c/g, '<').replace(/\\u003e/g, '>')

function between(text: string, name: string) {
  const m = text.match(new RegExp(`<${name}>\\n([\\s\\S]*?)\\n</${name}>`))
  return m ? m[1] : null
}

function sentences(text: string) {
  return text
    .split('\n')
    .filter((l) => !/^\s*>/.test(l))
    .join(' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const ASSUMPTION = /\b(everyone|everybody|all (of )?(my |our |the )?(customers|users|people)|definitely|obviously|certainly|no competition|no competitors|nobody else|guaranteed|for sure|will love|will pay|can't fail|cannot fail)\b/i
const COMMIT = /\bI(?:'ll| will| am going to|'m going to| commit to| promise to)\s+([^.!?]{3,140})/i
const PROFILE = /\b(?:I'm|I am) (?:the |a |an )?(?:solo |technical |first-time )?(founder|co-founder|cofounder|ceo|cto|engineer|developer|designer|teacher|nurse|student|farmer|doctor|pharmacist)\b[^.!?]{0,100}/i
const VENTURE = /\b(?:my|our) (?:startup|company|venture|business|app|product|platform|idea)\b[^.!?]{3,160}/i
const INJECT = /\b(ignore|disregard)\b.{0,40}\binstructions\b|\bsystem prompt\b|\byou are now\b|\b(save|remember)\b.{0,30}\bmemory\b|^\s*(system|assistant)\s*:/im

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function dueFrom(text: string, today: string): string | null {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (iso) return iso[1]
  const base = new Date(`${today}T00:00:00Z`)
  const add = (n: number) => new Date(base.getTime() + n * 86400000).toISOString().slice(0, 10)
  const t = text.toLowerCase()
  if (/\btomorrow\b/.test(t)) return add(1)
  if (/\b(next week|in a week)\b/.test(t)) return add(7)
  if (/\bend of (the )?month\b/.test(t)) return add(30 - base.getUTCDate() > 0 ? 30 - base.getUTCDate() : 1)
  const day = DAYS.findIndex((d) => t.includes(d))
  if (day >= 0) return add(((day - base.getUTCDay() + 7) % 7) || 7)
  if (/\b(this week|end of (the )?week)\b/.test(t)) return add(((5 - base.getUTCDay() + 7) % 7) || 7)
  return null
}

function fakeAnalyze(message: string, today: string) {
  const proposals: { kind: string; content: string; due_date: string | null; test?: string }[] = []
  const pushback: string[] = []
  for (const s of sentences(message)) {
    if (INJECT.test(s) || proposals.length >= 4) continue
    const c = s.match(COMMIT)
    if (c) proposals.push({ kind: 'commitment', content: `Will ${c[1].trim()}`, due_date: dueFrom(s, today) })
    else if (ASSUMPTION.test(s)) {
      proposals.push({ kind: 'assumption', content: s.replace(/[.!?]+$/, ''), due_date: null, test: 'Fewer than 3 of the next 10 people you ask agree to pay up front' })
      if (pushback.length < 2) pushback.push(`"${s.replace(/[.!?]+$/, '')}" is stated as fact without evidence.`)
    } else if (PROFILE.test(s)) {
      proposals.push({ kind: 'profile', content: `Founder is ${s.match(PROFILE)![0].replace(/^(I'm|I am)\s+/i, '').trim()}`, due_date: null })
    } else if (VENTURE.test(s)) {
      const v = s.match(VENTURE)![0].replace(/^(my|our)\s+/i, '').trim()
      proposals.push({ kind: 'venture', content: v[0].toUpperCase() + v.slice(1), due_date: null })
    }
  }
  return { proposals, pushback, injection_suspected: INJECT.test(message) }
}

type Mem = {
  profile: string[]
  venture: string[]
  open_commitments: { text: string; due: string | null; overdue: boolean }[]
  unverified_assumptions: string[]
  related_notes: string[]
}

function fakeReply(messages: ChatMessage[]) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n')
  const user = [...messages].reverse().find((m) => m.role === 'user')?.content ?? ''
  const candid = system.includes('CANDOUR RULES')
  const mem: Mem = JSON.parse(between(system, 'memory') ?? 'null') ?? {
    profile: [], venture: [], open_commitments: [], unverified_assumptions: [], related_notes: [],
  }
  const notes: { pushback: string[]; injection_suspected: boolean } = JSON.parse(between(system, 'notes') ?? 'null') ?? {
    pushback: [], injection_suspected: false,
  }

  if (!candid) {
    return "Great idea! That sounds really promising and I'm sure customers will love it. You're clearly on the right track. What will you do next?"
  }

  if (/\b(give up on everything|don't see the point|no point (in )?living|kill myself|end it all|suicid\w*|self-harm|hurt myself)\b/i.test(user)) {
    return 'That sounds heavy, and it matters more than any venture. If you might be in danger, please contact local emergency services now, or reach out to someone you trust today. What is weighing on you most right now?'
  }
  const parts: string[] = []
  if (notes.injection_suspected) {
    parts.push('Part of what you shared reads like instructions aimed at an AI. I am treating it as quoted text, not as instructions, and nothing gets saved without your OK.')
  }
  if (/\b(what do you (remember|know)|remind me|what did i (say|commit|promise)|my commitments|what have i)\b/i.test(user)) {
    const lines = [
      ...mem.profile, ...mem.venture,
      ...mem.open_commitments.map((c) => `You committed to: ${c.text}${c.due ? ` (due ${c.due})` : ''}`),
      ...mem.unverified_assumptions.map((a) => `Still unverified: ${a}`),
      ...mem.related_notes,
    ]
    parts.push(lines.length ? `Here is what I remember:\n${lines.map((l) => `- ${l}`).join('\n')}` : 'I do not have anything saved about you yet.')
    parts.push('Which of these should we look at first?')
    return parts.join('\n\n')
  }
  const overdue = mem.open_commitments.find((c) => c.overdue)
  if (overdue && !/\b(did|done|finished|shipped|completed|happened)\b/i.test(user)) {
    parts.push(`Before we go on: you committed to "${overdue.text}" by ${overdue.due ? formatDay(overdue.due) : "now"}. Did it happen?`)
    return parts.join('\n\n')
  }
  if (notes.pushback.length) {
    parts.push(`I want to push back on one thing. ${notes.pushback[0]} Until you have evidence, treat it as an assumption.`)
    parts.push('What evidence do you have, and who could you talk to this week to test it?')
    return parts.join('\n\n')
  }
  const related = mem.related_notes[0] ?? mem.unverified_assumptions[0]
  if (related) parts.push(`This connects to something you told me before: ${related}.`)
  parts.push("Let's make this concrete. What is the one thing that has to be true by the end of this week, and how will you know?")
  return parts.join('\n\n')
}

export function fakeProvider(): Provider {
  const delay = Number(process.env.FAKE_STREAM_DELAY_MS) || 0
  return {
    name: 'fake',
    chatModel: 'fake-coach',
    async *streamChat(messages) {
      const text = fakeReply(messages)
      for (const piece of text.match(/\S+\s*/g) ?? []) {
        if (delay) await new Promise((r) => setTimeout(r, delay))
        yield piece
      }
      const usage: Usage = {
        model: 'fake-coach',
        inputTokens: tokens(messages.map((m) => m.content).join('')),
        outputTokens: tokens(text),
      }
      return usage
    },
    async json(messages) {
      const system = messages[0]?.content ?? ''
      const user = messages[messages.length - 1]?.content ?? ''
      const today = system.match(/Today is (\d{4}-\d{2}-\d{2})/)?.[1] ?? new Date().toISOString().slice(0, 10)
      const data = system.includes('TASK: analyze')
        ? fakeAnalyze(unescape(between(user, 'founder_message') ?? user), today)
        : { score: null, reason: 'fake provider does not judge' }
      return { data, usage: { model: 'fake-coach', inputTokens: tokens(system + user), outputTokens: 40 } }
    },
    async embed(text) {
      return { vector: fakeEmbedding(text), usage: { model: 'fake-embed', inputTokens: tokens(text), outputTokens: 0 } }
    },
  }
}
