'use client'

import { useState } from 'react'
import { call } from './client-api'
import type { LedgerEvent, LedgerMemory } from './ledger'

type Patched = LedgerMemory & { event: LedgerEvent | null }

// Holds the founder's promises and guesses in the browser and keeps them in step with the server.
export function useLedger(initialItems: LedgerMemory[], initialEvents: LedgerEvent[]) {
  const [items, setItems] = useState(initialItems)
  const [events, setEvents] = useState(initialEvents)

  const upsert = (m: LedgerMemory) =>
    setItems((list) => (list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? { ...x, ...m } : x)) : [...list, m]))
  const addEvents = (list: LedgerEvent[]) => setEvents((old) => [...list, ...old])

  return {
    items,
    events,
    upsert,
    eventsFor: (id: string) => events.filter((e) => e.memory_id === id),
    async patch(id: string, body: Record<string, unknown>) {
      const { event, ...m } = await call<Patched>(`/api/memories/${id}`, 'PATCH', body)
      if (m.kind === 'commitment' || m.kind === 'assumption') upsert(m)
      if (event) addEvents([event])
      return m
    },
    async record(id: string, body: Record<string, unknown>) {
      const res = await call<{ memory: LedgerMemory; events: LedgerEvent[] }>(`/api/memories/${id}/events`, 'POST', body)
      upsert(res.memory)
      addEvents(res.events)
      return res.memory
    },
  }
}

export type Ledger = ReturnType<typeof useLedger>
