'use client'

import { useState } from 'react'
import { confidence, defaultVerdictDate, type LedgerMemory } from '@/lib/ledger'
import { formatDate, formatDay, STATE_LABEL } from '@/lib/labels'
import type { Ledger } from '@/lib/use-ledger'
import { DateChoice, Meter } from './ledger-ui'

const STEPS = ['unverified', 'testing', 'verified', 'disproved'] as const
export const TONE: Record<string, string> = { unverified: 'neutral', testing: 'amber', verified: 'green', disproved: 'red' }

// Everything about one guess: where it stands, the test, and the evidence so far.
export function GuessDetail({ guess, ledger, today }: { guess: LedgerMemory; ledger: Ledger; today: string }) {
  const events = ledger.eventsFor(guess.id)
  const evidence = events.filter((e) => e.type === 'evidence')
  const c = confidence(guess.state, events)
  const [planning, setPlanning] = useState(false)
  const [plan, setPlan] = useState(guess.test_plan ?? '')
  const [date, setDate] = useState(guess.due_date ?? defaultVerdictDate(today))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await fn()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function savePlan(e: React.FormEvent) {
    e.preventDefault()
    const body: Record<string, unknown> = { test_plan: plan, due_date: date }
    if (guess.state === 'unverified') body.state = 'testing'
    if (await run(() => ledger.patch(guess.id, body))) setPlanning(false)
  }

  async function log(stance: 'for' | 'against') {
    if (!note.trim()) return setError('Write what you learned first.')
    if (await run(() => ledger.record(guess.id, { type: 'evidence', stance, note }))) setNote('')
  }

  const planForm = (
    <form className="builder" onSubmit={savePlan}>
      <div>
        <label htmlFor={`plan-${guess.id}`}>What result would prove this wrong?</label>
        <textarea id={`plan-${guess.id}`} rows={4} maxLength={500} value={plan} onChange={(e) => setPlan(e.target.value)} autoFocus />
      </div>
      <DateChoice today={today} value={date} onChange={setDate} label="Verdict by" />
      <div className="row">
        <button className="btn btn-primary btn-small" disabled={busy || !plan.trim() || !date}>{busy ? 'Saving...' : 'Save the test'}</button>
        <button type="button" className="btn btn-small btn-quiet" onClick={() => setPlanning(false)}>Cancel</button>
      </div>
    </form>
  )

  return (
    <article className="detail" aria-labelledby={`g-${guess.id}`} data-testid="guess-detail">
      <p className="small muted">Guess, saved {formatDate(guess.created_at)}</p>
      <h2 id={`g-${guess.id}`} className="detail-title">{guess.content}</h2>

      <div className="stepper" role="group" aria-label="Where this guess stands">
        {STEPS.map((s) => (
          <button key={s} type="button" aria-pressed={guess.state === s} className={guess.state === s ? `on tone-${TONE[s]}` : undefined}
            disabled={busy} onClick={() => guess.state !== s && run(() => ledger.patch(guess.id, { state: s }))}>
            {STATE_LABEL[s]}
          </button>
        ))}
      </div>

      <h3 className="detail-h">How sure you can be</h3>
      <Meter level={c.level} tone={TONE[guess.state]} big />
      <p className="small muted meter-read">
        {c.words}
        {evidence.length ? `: ${c.support} for, ${c.against} against` : ''}
      </p>

      <section className="detail-block" aria-labelledby={`t-${guess.id}`}>
        <h3 id={`t-${guess.id}`} className="detail-h">
          The test
          {guess.test_plan && !planning && (
            <button type="button" className="link-btn" onClick={() => setPlanning(true)}>Edit</button>
          )}
        </h3>
        {planning ? (
          planForm
        ) : guess.test_plan ? (
          <>
            <p>Proved wrong if: {guess.test_plan}</p>
            {guess.state === 'testing' && guess.due_date && (
              <p className={`small due-line${guess.due_date < today ? ' late' : ''}`}>
                Verdict {guess.due_date < today ? 'was due' : 'due'} {formatDay(guess.due_date)}
              </p>
            )}
            {guess.closed_at && <p className="small muted">Closed {formatDay(guess.closed_at)}</p>}
          </>
        ) : (
          <>
            <p className="small muted">A guess becomes useful when you know what result would prove it wrong.</p>
            <button type="button" className="btn btn-small" onClick={() => setPlanning(true)}>Plan a test</button>
          </>
        )}
      </section>

      <section className="detail-block" aria-labelledby={`e-${guess.id}`}>
        <h3 id={`e-${guess.id}`} className="detail-h">
          Evidence <span className="muted">{evidence.length}</span>
        </h3>
        {evidence.length ? (
          <ul className="log">
            {evidence.map((e) => (
              <li key={e.id}>
                <span className={`mk mk-${e.stance}`} aria-hidden="true">{e.stance === 'for' ? '+' : '-'}</span>
                <span>
                  <span className="sr-only">{e.stance === 'for' ? 'Supports it: ' : 'Goes against it: '}</span>
                  {e.note}
                  <time dateTime={e.created_at}>{formatDay(e.created_at)}</time>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">Nothing logged yet. Write down what you see, even when it goes against the guess.</p>
        )}
        <form className="add-evidence" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor={`n-${guess.id}`} className="sr-only">What did you learn?</label>
          <input id={`n-${guess.id}`} placeholder="What did you learn?" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="two">
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => log('for')}>Supports it</button>
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => log('against')}>Goes against it</button>
          </div>
        </form>
      </section>
      {error && <p className="error small" role="alert">{error}</p>}
    </article>
  )
}
