'use client'

import Link from 'next/link'
import { useState } from 'react'
import { DateChoice } from '@/components/ledger-ui'
import { formatDay, WEEKDAYS } from '@/lib/labels'
import { confidence, dateChoices, defaultVerdictDate, nextReviewDate, reviewQueue, type LedgerEvent, type LedgerMemory } from '@/lib/ledger'
import { useLedger, type Ledger } from '@/lib/use-ledger'

type Verdict = 'kept' | 'partly' | 'missed'
type Outcome = 'kept' | 'retry' | 'dropped' | 'verified' | 'disproved' | 'testing'

const REASONS = [
  ['no_time', 'No time'],
  ['awkward', 'Felt awkward'],
  ['not_important', 'Not important now'],
  ['other', 'Something else'],
] as const

function PromiseStep({ item, ledger, today, onDone }: { item: LedgerMemory; ledger: Ledger; today: string; onDone: (o: Outcome) => void }) {
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [reason, setReason] = useState<string | null>(null)
  const [date, setDate] = useState(dateChoices(today)[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function answer(next: 'close' | 'retry' | 'drop') {
    setBusy(true)
    setError('')
    try {
      await ledger.record(item.id, { type: 'review', verdict, reason, next, due_date: next === 'retry' ? date : null })
      onDone(next === 'close' ? 'kept' : next === 'retry' ? 'retry' : 'dropped')
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="review-title">{item.content}</h2>
      <p className="muted review-due">Due {formatDay(item.due_date)}.</p>
      <div className="verdict" role="group" aria-label="Did you keep it?">
        {(['kept', 'partly', 'missed'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={verdict === v} className={verdict === v ? `on v-${v}` : undefined} onClick={() => setVerdict(v)}>
            {v === 'kept' ? 'Kept' : v === 'partly' ? 'Partly' : 'Missed'}
          </button>
        ))}
      </div>
      {verdict && verdict !== 'kept' && (
        <>
          <fieldset className="date-choice">
            <legend>What got in the way?</legend>
            <div className="choices">
              {REASONS.map(([value, label]) => (
                <button key={value} type="button" className="choice" aria-pressed={reason === value} onClick={() => setReason(reason === value ? null : value)}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <DateChoice today={today} value={date} onChange={setDate} label="Try again by" />
        </>
      )}
      {error && <p className="error small" role="alert">{error}</p>}
      <div className="review-foot">
        {verdict === 'kept' && (
          <button className="btn btn-primary" disabled={busy} onClick={() => answer('close')}>Next</button>
        )}
        {verdict && verdict !== 'kept' && (
          <>
            <button className="btn" disabled={busy} onClick={() => answer('drop')}>Drop it</button>
            <button className="btn btn-primary" disabled={busy || !date} onClick={() => answer('retry')}>Try again by {formatDay(date)}</button>
          </>
        )}
      </div>
    </>
  )
}

function TestStep({ item, ledger, today, onDone }: { item: LedgerMemory; ledger: Ledger; today: string; onDone: (o: Outcome) => void }) {
  const events = ledger.eventsFor(item.id)
  const c = confidence(item.state, events)
  const latest = events.filter((e) => e.type === 'evidence').slice(0, 3)
  const [extend, setExtend] = useState(false)
  const [date, setDate] = useState(defaultVerdictDate(today))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function decide(body: Record<string, unknown>, outcome: Outcome) {
    setBusy(true)
    setError('')
    try {
      await ledger.patch(item.id, body)
      onDone(outcome)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="review-title">{item.content}</h2>
      <p className="muted review-due">Verdict was due {formatDay(item.due_date)}.</p>
      {item.test_plan && <p className="review-plan">Proved wrong if: {item.test_plan}</p>}
      <p className="small"><strong>{c.support} for, {c.against} against.</strong>{latest.length ? ' Latest evidence:' : ' No evidence logged yet.'}</p>
      {latest.length > 0 && (
        <ul className="log">
          {latest.map((e) => (
            <li key={e.id}>
              <span className={`mk mk-${e.stance}`} aria-hidden="true">{e.stance === 'for' ? '+' : '-'}</span>
              <span>
                <span className="sr-only">{e.stance === 'for' ? 'Supports it: ' : 'Goes against it: '}</span>
                {e.note}
              </span>
            </li>
          ))}
        </ul>
      )}
      {extend ? (
        <>
          <DateChoice today={today} value={date} onChange={setDate} label="Keep testing until" />
          <div className="review-foot">
            <button className="btn btn-quiet" onClick={() => setExtend(false)}>Back</button>
            <button className="btn btn-primary" disabled={busy || !date} onClick={() => decide({ due_date: date }, 'testing')}>
              Keep testing until {formatDay(date)}
            </button>
          </div>
        </>
      ) : (
        <div className="verdict" role="group" aria-label="What did the test show?">
          <button type="button" disabled={busy} onClick={() => decide({ state: 'verified' }, 'verified')}>Confirmed</button>
          <button type="button" disabled={busy} onClick={() => decide({ state: 'disproved' }, 'disproved')}>Proved wrong</button>
          <button type="button" disabled={busy} onClick={() => setExtend(true)}>Keep testing</button>
        </div>
      )}
      {error && <p className="error small" role="alert">{error}</p>}
    </>
  )
}

const SUMMARY: [Outcome, string][] = [
  ['kept', 'kept'],
  ['retry', 'moved to a new date'],
  ['dropped', 'dropped'],
  ['verified', 'confirmed'],
  ['disproved', 'proved wrong'],
  ['testing', 'still being tested'],
]

export function Weekly(props: { items: LedgerMemory[]; events: LedgerEvent[]; today: string; reviewDay: number }) {
  const { today } = props
  const ledger = useLedger(props.items, props.events)
  // the queue is fixed when the review starts, so answered items do not shift the steps
  const [queue] = useState(() => reviewQueue(props.items, today).map((m) => m.id))
  const [step, setStep] = useState(0)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const next = nextReviewDate(props.reviewDay, today)
  const dayLine = (
    <p className="small muted">
      Your review day is {WEEKDAYS[props.reviewDay]}. <Link href="/memory#review-day">Change it</Link>
    </p>
  )

  if (!queue.length) {
    return (
      <div className="review-card">
        <h2 className="review-title">Nothing to close right now</h2>
        <p className="muted">
          No promises or tests have reached their date. {next === today ? 'Today is your review day, so check back after your next due date.' : `Your next review is ${formatDay(next)}.`}
        </p>
        <div className="review-foot review-foot-start">
          <Link className="btn" href="/ledger">Open your ledger</Link>
        </div>
        {dayLine}
      </div>
    )
  }

  const item = ledger.items.find((m) => m.id === queue[step])
  if (!item) {
    const counts = SUMMARY.map(([o, label]) => [outcomes.filter((x) => x === o).length, label] as const).filter(([n]) => n)
    return (
      <div className="review-card" data-testid="review-done">
        <h2 className="review-title">Review done</h2>
        <p>{counts.map(([n, label]) => `${n} ${label}`).join(', ')}.</p>
        <p className="muted">Kocha will bring up anything you moved when its new date comes.</p>
        <div className="review-foot review-foot-start">
          <Link className="btn btn-primary" href="/chat">Back to Talk</Link>
          <Link className="btn" href="/ledger">Open your ledger</Link>
        </div>
      </div>
    )
  }

  const done = (o: Outcome) => {
    setOutcomes((list) => [...list, o])
    setStep((s) => s + 1)
  }
  const isPromise = item.kind === 'commitment'
  return (
    <div className="review-card" data-testid="review-step">
      <div className="progress" role="progressbar" aria-label="Review progress" aria-valuemin={1} aria-valuemax={queue.length} aria-valuenow={step + 1}>
        {queue.map((id, i) => <i key={id} className={i <= step ? 'on' : undefined} />)}
      </div>
      <p className="small muted">
        {isPromise ? 'Promise' : 'Test'} {step + 1} of {queue.length}
      </p>
      {isPromise ? (
        <PromiseStep key={item.id} item={item} ledger={ledger} today={today} onDone={done} />
      ) : (
        <TestStep key={item.id} item={item} ledger={ledger} today={today} onDone={done} />
      )}
      <div className="review-skip">
        <button className="link-btn" onClick={() => setStep((s) => s + 1)}>Skip for now</button>
      </div>
    </div>
  )
}
