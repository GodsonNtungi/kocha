export const KINDS = ['profile', 'venture', 'commitment', 'assumption', 'note'] as const
export type Kind = (typeof KINDS)[number]

export const STATES: Record<Kind, readonly string[] | null> = {
  profile: null,
  venture: null,
  note: null,
  commitment: ['open', 'done', 'dropped'],
  assumption: ['unverified', 'verified', 'disproved'],
}

export const DEFAULT_STATE: Record<Kind, string | null> = {
  profile: null,
  venture: null,
  note: null,
  commitment: 'open',
  assumption: 'unverified',
}

export type MemoryItem = {
  id?: string
  kind: Kind
  content: string
  state?: string | null
  due_date?: string | null
}

export type Proposal = { kind: Kind; content: string; due_date: string | null }

export type Mode = 'full' | 'lean' | 'offline'
