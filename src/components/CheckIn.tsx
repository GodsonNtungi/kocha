'use client'

import { useState } from 'react'
import { dateChoices, type LedgerMemory } from '@/lib/ledger'
import { formatDay } from '@/lib/labels'
import type { Ledger } from '@/lib/use-ledger'
import { DateChoice } from './ledger-ui'

// Kocha asks about a promise on or after its due day. Answers go into the founder's record.
export function CheckIn({ item, ledger, today, onClose }: { item: LedgerMemory; ledger: Ledger; today: string; onClose: () => void }) {
  const [moving, setMoving] = useState(false)
  const [date, setDate] = useState(dateChoices(today)[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const late = !!item.due_date && item.due_date < today

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await fn()
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  // moving a late promise counts as a miss; moving one due today does not
  const move = () =>
    run(() => (late ? ledger.record(item.id, { type: 'review', verdict: 'missed', next: 'retry', due_date: date }) : ledger.patch(item.id, { due_date: date })))

  return (
    <div className="checkin" data-testid="check-in">
      <p className="checkin-when">Kocha, {late ? `about a promise due ${formatDay(item.due_date)}` : 'about a promise due today'}</p>
      <p>
        You said: <strong>{item.content}</strong>. How did it go?
      </p>
      {moving ? (
        <div className="builder">
          <DateChoice today={today} value={date} onChange={setDate} label="New date" />
          <div className="row">
            <button className="btn btn-primary btn-small" disabled={busy || !date} onClick={move}>{busy ? 'Saving...' : 'Move it'}</button>
            <button className="btn btn-small btn-quiet" onClick={() => setMoving(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button className="btn btn-primary btn-small" disabled={busy} onClick={() => run(() => ledger.record(item.id, { type: 'review', verdict: 'kept' }))}>
            {busy ? 'Saving...' : 'I kept it'}
          </button>
          <button className="btn btn-small" disabled={busy} onClick={() => setMoving(true)}>Move the date</button>
          <button className="btn btn-small btn-quiet" disabled={busy} onClick={onClose}>Ask me later</button>
        </div>
      )}
      {error && <p className="error small" role="alert">{error}</p>}
    </div>
  )
}
