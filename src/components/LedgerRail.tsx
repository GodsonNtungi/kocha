'use client'

import Link from 'next/link'
import { useState } from 'react'
import { addDays, formatDay, WEEKDAYS } from '@/lib/labels'
import { confidence, dueLabel, record, reviewQueue, type LedgerMemory } from '@/lib/ledger'
import type { Ledger } from '@/lib/use-ledger'
import { ForAgainst, RecordStrip } from './ledger-ui'

const byDue = (a: LedgerMemory, b: LedgerMemory) => (a.due_date ?? '9999') < (b.due_date ?? '9999') ? -1 : 1

export function PromiseList({ ledger, today, limit = 6 }: { ledger: Ledger; today: string; limit?: number }) {
  const [error, setError] = useState('')
  const [ticking, setTicking] = useState<Record<string, boolean>>({})
  const weekAgo = addDays(today, -7)
  const open = ledger.items.filter((m) => m.kind === 'commitment' && m.state === 'open').sort(byDue)
  const kept = ledger.items.filter((m) => m.kind === 'commitment' && m.state === 'done' && (m.closed_at ?? '') >= weekAgo)
  const shown = [...open.slice(0, limit), ...kept.slice(0, Math.max(0, limit - open.length))]

  // the tick shows at once; it is undone if the server says no
  async function toggle(m: LedgerMemory) {
    setError('')
    setTicking((t) => ({ ...t, [m.id]: m.state !== 'done' }))
    try {
      await ledger.patch(m.id, { state: m.state === 'done' ? 'open' : 'done' })
    } catch (e) {
      setError((e as Error).message)
    }
    setTicking((t) => {
      const next = { ...t }
      delete next[m.id]
      return next
    })
  }

  if (!shown.length) return <p className="small muted">None open. When you say you will do something, Kocha offers to track it.</p>
  return (
    <>
      <ul className="todo">
        {shown.map((m) => {
          const label = m.state === 'done' ? `Kept ${formatDay(m.closed_at)}` : dueLabel(m.due_date, today)
          return (
            <li key={m.id}>
              <label>
                <input type="checkbox" checked={ticking[m.id] ?? m.state === 'done'} disabled={m.id in ticking} onChange={() => toggle(m)} />
                <span>
                  <span className="todo-text">{m.content}</span>
                  <small className={m.state === 'open' && m.due_date && m.due_date < today ? 'late' : undefined}>{label}</small>
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      {open.length > limit && <p className="small"><Link href="/ledger">{open.length - limit} more open</Link></p>}
      {error && <p className="error small" role="alert">{error}</p>}
    </>
  )
}

export function LedgerRail({ ledger, today, reviewDay }: { ledger: Ledger; today: string; reviewDay: number }) {
  const commitments = ledger.items.filter((m) => m.kind === 'commitment')
  const tests = ledger.items.filter((m) => m.kind === 'assumption' && m.state === 'testing').sort(byDue)
  const dueThisWeek = commitments.filter((m) => m.state === 'open' && m.due_date && m.due_date <= addDays(today, 7)).length
  const queue = reviewQueue(ledger.items, today)
  const isReviewDay = new Date(`${today}T00:00:00Z`).getUTCDay() === reviewDay

  return (
    <>
      <section className="panel rail-panel" aria-labelledby="rail-promises">
        <h2 id="rail-promises">Promises <span>{dueThisWeek} due this week</span></h2>
        <PromiseList ledger={ledger} today={today} />
      </section>

      <section className="panel rail-panel" aria-labelledby="rail-tests">
        <h2 id="rail-tests">Tests running <span>{tests.length}</span></h2>
        {tests.length ? (
          tests.slice(0, 4).map((t) => {
            const c = confidence(t.state, ledger.eventsFor(t.id))
            return (
              <Link key={t.id} href={`/ledger?guess=${t.id}`} className="test-row">
                <span className="test-name">{t.content}</span>
                <ForAgainst support={c.support} against={c.against} />
                <small>
                  {c.support} for, {c.against} against{t.due_date ? `, verdict ${formatDay(t.due_date)}` : ''}
                </small>
              </Link>
            )
          })
        ) : (
          <p className="small muted">None yet. Turn a guess into a test and its evidence shows up here.</p>
        )}
      </section>

      <section className="panel rail-panel" aria-labelledby="rail-record">
        <h2 id="rail-record">Your record <span>last 14 days</span></h2>
        <RecordStrip days={record(commitments, ledger.events, today)} />
      </section>

      <section className="panel rail-panel" aria-labelledby="rail-review">
        <h2 id="rail-review">Weekly review <span>{isReviewDay ? 'today' : WEEKDAYS[reviewDay]}</span></h2>
        <p className="small muted">
          {queue.length ? `${queue.length} thing${queue.length === 1 ? '' : 's'} to close.` : 'Nothing to close right now.'}
        </p>
        <Link className={`btn btn-small${isReviewDay && queue.length ? ' btn-primary' : ''}`} href="/weekly">
          {isReviewDay ? 'Start review' : 'Open review'}
        </Link>
      </section>
    </>
  )
}
