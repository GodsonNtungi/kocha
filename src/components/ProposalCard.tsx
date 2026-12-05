'use client'

import { useState } from 'react'
import type { Kind } from '@/lib/coach/types'
import { formatDate, KIND_LABEL } from '@/lib/labels'

export type ProposalItem = { id: string; kind: Kind; content: string; due_date: string | null }
export type SavedMemory = ProposalItem & { state: string | null; status: 'proposed' | 'active' }

export function ProposalCard({ item, onDone }: { item: ProposalItem; onDone: (saved: SavedMemory | null) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(item.content)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function approve(content?: string) {
    setBusy(true)
    setError('')
    const res = await fetch(`/api/memories/${item.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(content ? { approve: true, content } : { approve: true }),
    })
    setBusy(false)
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? 'Could not save.')
    onDone(await res.json())
  }

  async function reject() {
    setBusy(true)
    const res = await fetch(`/api/memories/${item.id}`, { method: 'DELETE' })
    setBusy(false)
    if (!res.ok && res.status !== 404) return setError('Could not remove it.')
    onDone(null)
  }

  return (
    <div className="proposal" data-testid="proposal">
      <span className="tag">
        {KIND_LABEL[item.kind]}
        {item.due_date ? ` - due ${formatDate(item.due_date)}` : ''}
      </span>
      {editing ? (
        <>
          <label className="sr-only" htmlFor={`edit-${item.id}`}>Edit what Kocha remembers</label>
          <textarea id={`edit-${item.id}`} rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </>
      ) : (
        <p className="proposal-text">{item.content}</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {editing ? (
          <>
            <button className="btn btn-primary btn-small" disabled={busy || !text.trim()} onClick={() => approve(text)}>
              Save and remember
            </button>
            <button className="btn btn-small" disabled={busy} onClick={() => { setEditing(false); setText(item.content) }}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-primary btn-small" disabled={busy} onClick={() => approve()}>
              Remember
            </button>
            <button className="btn btn-small" disabled={busy} onClick={() => setEditing(true)}>
              Edit
            </button>
            <button className="btn btn-small" disabled={busy} onClick={reject}>
              Don&apos;t keep
            </button>
          </>
        )}
      </div>
    </div>
  )
}
