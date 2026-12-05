import type { Kind } from './coach/types'

export const KIND_LABEL: Record<Kind, string> = {
  profile: 'About you',
  venture: 'Your venture',
  commitment: 'Promise',
  assumption: 'Guess',
  note: 'Note',
}

export const SECTION_LABEL: Record<Kind, string> = {
  profile: 'About you',
  venture: 'Your venture',
  commitment: 'Promises',
  assumption: 'Guesses',
  note: 'Notes',
}

export const STATE_LABEL: Record<string, string> = {
  open: 'Open',
  done: 'Kept',
  dropped: 'Dropped',
  unverified: 'Not tested',
  testing: 'Testing',
  verified: 'Confirmed',
  disproved: 'Proved wrong',
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const utc = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`)

export function formatDate(iso: string | null | undefined) {
  if (!iso) return ''
  return utc(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

// "Fri 12 Dec": for dates near today, where the year is noise
export function formatDay(iso: string | null | undefined) {
  if (!iso) return ''
  return utc(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function addDays(iso: string, n: number) {
  return new Date(utc(iso).getTime() + n * 86400000).toISOString().slice(0, 10)
}

export const weekday = (iso: string) => utc(iso).getUTCDay()
