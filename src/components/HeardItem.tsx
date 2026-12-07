'use client'

import { useEffect, useRef, useState } from 'react'
import type { Kind } from '@/lib/coach/types'
import { call } from '@/lib/client-api'
import { defaultVerdictDate, type LedgerEvent, type LedgerMemory } from '@/lib/ledger'
import { formatDay, KIND_LABEL } from '@/lib/labels'
import { DateChoice } from './ledger-ui'

export type ProposalItem = { id: string; kind: Kind; content: string; due_date: string | null; test_plan?: string | null }
export type SavedMemory = LedgerMemory & { kind: Kind; status: 'proposed' | 'active'; event: LedgerEvent | null }

type Mode = 'idle' | 'test' | 'edit'

// One thing Kocha heard and suggests keeping. Nothing is kept until the founder picks an action.
export function HeardItem({ item, today, onDone }: { item: ProposalItem; today: string; onDone: (saved: SavedMemory | null) => void }) {
  const [mode, setMode] = useState<Mode>('idle')
  const [text, setText] = useState(item.content)
  const [plan, setPlan] = useState(item.test_plan ?? '')
  const [date, setDate] = useState(item.due_date ?? (item.kind === 'assumption' ? defaultVerdictDate(today) : ''))
  // which action is in flight, so only that button says it is saving
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const box = useRef<HTMLDivElement>(null)

  // an opened form must not sit under the sticky composer
  useEffect(() => {
    if (mode !== 'idle') box.current?.scrollIntoView({ block: 'nearest' })
  }, [mode])

  async function keep(body: Record<string, unknown> = {}, tag = 'keep') {
    setBusy(tag)
    setError('')
    try {
      onDone(await call<SavedMemory>(`/api/memories/${item.id}`, 'PATCH', { approve: true, ...body }))
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  async function drop() {
    setBusy('drop')
    const res = await fetch(`/api/memories/${item.id}`, { method: 'DELETE' }).catch(() => null)
    setBusy(null)
    if (!res || (!res.ok && res.status !== 404)) return setError('Could not remove it.')
    onDone(null)
  }

  const isGuess = item.kind === 'assumption'
  const isPromise = item.kind === 'commitment'
  const cancel = () => {
    setMode('idle')
    setText(item.content)
    setError('')
  }

  return (
    <div className="heard-item" data-testid="proposal" ref={box}>
      <span className={`kind kind-${item.kind}`}>
        {KIND_LABEL[item.kind]}
        {isPromise && item.due_date ? `, due ${formatDay(item.due_date)}` : ''}
      </span>
      {mode === 'edit' ? (
        <>
          <label className="sr-only" htmlFor={`edit-${item.id}`}>Edit what Kocha remembers</label>
          <textarea id={`edit-${item.id}`} rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </>
      ) : (
        <p className="heard-text">{item.content}</p>
      )}

      {mode === 'test' && (
        <form
          className="builder"
          onSubmit={(e) => {
            e.preventDefault()
            keep({ state: 'testing', test_plan: plan, due_date: date }, 'test')
          }}
        >
          <div>
            <label htmlFor={`plan-${item.id}`}>What result would prove this wrong?</label>
            <textarea id={`plan-${item.id}`} rows={2} maxLength={500} value={plan} onChange={(e) => setPlan(e.target.value)} autoFocus
              placeholder="For example: fewer than 3 of the next 10 people I ask pay a deposit" />
            {item.test_plan && <p className="hint">Kocha suggested this. Change it if it does not fit.</p>}
          </div>
          <DateChoice today={today} value={date} onChange={setDate} label="Verdict by" />
          <div className="row">
            <button className="btn btn-primary" disabled={!!busy || !plan.trim() || !date}>{busy === 'test' ? 'Starting...' : 'Start the test'}</button>
            <button type="button" className="btn btn-quiet" onClick={cancel}>Cancel</button>
          </div>
        </form>
      )}

      {mode === 'edit' && isPromise && (
        <div className="builder">
          <DateChoice today={today} value={date} onChange={setDate} label="Due" />
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {mode === 'idle' && (
        <div className="row">
          {isGuess ? (
            <>
              <button className="btn btn-primary btn-small" disabled={!!busy} onClick={() => setMode('test')}>Turn into a test</button>
              <button className="btn btn-small" disabled={!!busy} onClick={() => keep({}, 'guess')}>{busy === 'guess' ? 'Saving...' : 'Keep as a guess'}</button>
            </>
          ) : (
            <>
              <button className="btn btn-primary btn-small" disabled={!!busy} onClick={() => keep()}>
                {busy === 'keep' ? 'Saving...' : isPromise ? (item.due_date ? 'Keep the date' : 'Keep it') : 'Remember'}
              </button>
              <button className="btn btn-small" disabled={!!busy} onClick={() => setMode('edit')}>{isPromise ? 'Change it' : 'Edit'}</button>
            </>
          )}
          <button className="btn btn-small btn-quiet" disabled={!!busy} onClick={drop}>{busy === 'drop' ? 'Removing...' : <>Don&apos;t keep</>}</button>
        </div>
      )}
      {mode === 'edit' && (
        <div className="row">
          <button className="btn btn-primary btn-small" disabled={!!busy || !text.trim()}
            onClick={() => keep({ content: text, ...(isPromise ? { due_date: date || null } : {}) })}>
            {busy === 'keep' ? 'Saving...' : 'Save and remember'}
          </button>
          <button className="btn btn-small btn-quiet" disabled={!!busy} onClick={cancel}>Cancel</button>
        </div>
      )}
    </div>
  )
}
