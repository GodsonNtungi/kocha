'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { Pair } from '@/lib/review'

export function Review({ pairs, total }: { pairs: Pair[]; total: number }) {
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (total === 0) {
    return (
      <p className="notice">
        No differences between the baseline and the latest run. Change the prompt or model, run <code>npm run eval</code>, then
        come back.
      </p>
    )
  }
  const pair = pairs[index]
  if (!pair) {
    return (
      <div className="stack">
        <p className="notice">All {total} pairs reviewed. Thank you.</p>
        <Link href="/admin" className="btn">See the tally</Link>
      </div>
    )
  }

  async function vote(choice: 'A' | 'B' | 'tie') {
    setBusy(true)
    setError('')
    const res = await fetch('/api/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ caseId: pair.id, choice }),
    })
    setBusy(false)
    if (!res.ok) return setError('Could not save the vote. Try again.')
    setIndex((i) => i + 1)
  }

  return (
    <div className="stack">
      <p className="small muted">
        {total - pairs.length + index + 1} of {total}
      </p>
      <div>
        <h2 style={{ marginBottom: 8 }}>Founder said</h2>
        <p className="quote">{pair.message}</p>
      </div>
      <div className="pair">
        <section className="panel" aria-labelledby="reply-a">
          <h3 id="reply-a" className="tag">Reply A</h3>
          <p className="pair-option" style={{ marginTop: 8 }}>{pair.a}</p>
        </section>
        <section className="panel" aria-labelledby="reply-b" style={{ marginTop: 0 }}>
          <h3 id="reply-b" className="tag">Reply B</h3>
          <p className="pair-option" style={{ marginTop: 8 }}>{pair.b}</p>
        </section>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn btn-primary" disabled={busy} onClick={() => vote('A')}>A is better</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => vote('B')}>B is better</button>
        <button className="btn" disabled={busy} onClick={() => vote('tie')}>About the same</button>
      </div>
    </div>
  )
}
