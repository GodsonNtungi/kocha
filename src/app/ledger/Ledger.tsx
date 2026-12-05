'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { GuessDetail, TONE } from '@/components/GuessDetail'
import { Meter, RecordStrip } from '@/components/ledger-ui'
import { PromiseList } from '@/components/LedgerRail'
import { formatDay, STATE_LABEL } from '@/lib/labels'
import { confidence, record, type LedgerEvent, type LedgerMemory } from '@/lib/ledger'
import { useLedger } from '@/lib/use-ledger'

const STATES = ['unverified', 'testing', 'verified', 'disproved'] as const

export function Ledger(props: { items: LedgerMemory[]; events: LedgerEvent[]; today: string; selected: string | null }) {
  const { today } = props
  const ledger = useLedger(props.items, props.events)
  const guesses = ledger.items.filter((m) => m.kind === 'assumption')
  const first = guesses.find((g) => g.id === props.selected) ?? guesses.find((g) => g.state === 'testing') ?? guesses[0]
  const [selected, setSelected] = useState(first?.id ?? null)
  const [filter, setFilter] = useState<string>(first?.state ?? 'unverified')
  const detail = useRef<HTMLDivElement>(null)
  const guess = guesses.find((g) => g.id === selected)
  const shown = guesses.filter((g) => g.state === filter)
  // when the open guess moves to another state, the list follows it
  const [seenState, setSeenState] = useState(guess?.state)
  if (guess && guess.state !== seenState) {
    setSeenState(guess.state)
    setFilter(guess.state)
  }

  function pick(id: string) {
    setSelected(id)
    // on a phone the detail sits below the list
    if (window.matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }

  return (
    <div className="ledger">
      <section className="ledger-promises" aria-labelledby="h-promises">
        <div className="section-title">
          <h2 id="h-promises">Promises</h2>
          <span className="small muted">Tick one when you keep it.</span>
        </div>
        <div className="promises-grid">
          <div className="panel">
            <PromiseList ledger={ledger} today={today} limit={20} />
          </div>
          <div className="panel">
            <h3 className="detail-h">Your record</h3>
            <RecordStrip days={record(ledger.items.filter((m) => m.kind === 'commitment'), ledger.events, today)} />
          </div>
        </div>
      </section>

      <section aria-labelledby="h-guesses">
        <div className="section-title">
          <h2 id="h-guesses">Guesses</h2>
          <span className="small muted">Move a guess to Testing once you know what would prove it wrong.</span>
        </div>
        {guesses.length === 0 ? (
          <div className="panel empty-panel">
            <p>No guesses yet. When you state something as fact in a chat, Kocha points it out and offers to turn it into a test.</p>
            <Link className="btn btn-small" href="/chat">Talk to Kocha</Link>
          </div>
        ) : (
          <div className="guesses">
            <div>
              <div className="filter" role="group" aria-label="Show guesses that are">
                {STATES.map((s) => (
                  <button key={s} type="button" className="choice" aria-pressed={filter === s} onClick={() => setFilter(s)}>
                    {STATE_LABEL[s]} <span className="count">{guesses.filter((g) => g.state === s).length}</span>
                  </button>
                ))}
              </div>
              {shown.length ? (
                <ul className="guess-list">
                  {shown.map((g) => {
                    const c = confidence(g.state, ledger.eventsFor(g.id))
                    const n = ledger.eventsFor(g.id).filter((e) => e.type === 'evidence').length
                    return (
                      <li key={g.id}>
                        <button type="button" className="guess-card" aria-pressed={g.id === selected} onClick={() => pick(g.id)}>
                          <span className="guess-name">{g.content}</span>
                          <span className="guess-meta">
                            <Meter level={c.level} tone={TONE[g.state]} />
                            <span>
                              {n ? `${n} evidence` : 'No evidence yet'}
                              {g.state === 'testing' && g.due_date ? `, verdict ${formatDay(g.due_date)}` : ''}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="small muted empty-filter">Nothing here right now.</p>
              )}
            </div>
            <div ref={detail} className="detail-wrap">
              {guess ? <GuessDetail key={guess.id} guess={guess} ledger={ledger} today={today} /> : <p className="small muted">Pick a guess to see its test and evidence.</p>}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
