import type { Kind } from './coach/types'

export const KIND_LABEL: Record<Kind, string> = {
  profile: 'About you',
  venture: 'Your venture',
  commitment: 'Commitment',
  assumption: 'Assumption to test',
  note: 'Note',
}

export const STATE_LABEL: Record<string, string> = {
  open: 'Open',
  done: 'Done',
  dropped: 'Dropped',
  unverified: 'Not tested yet',
  verified: 'Confirmed',
  disproved: 'Proved wrong',
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return ''
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
