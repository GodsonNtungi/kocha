'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { HeardItem, type SavedMemory } from '@/components/HeardItem'
import { call } from '@/lib/client-api'
import { STATES, type Kind } from '@/lib/coach/types'
import { formatDate, SECTION_LABEL, STATE_LABEL, WEEKDAYS } from '@/lib/labels'

export type Row = {
  id: string
  kind: Kind
  content: string
  status: 'proposed' | 'active'
  state: string | null
  due_date: string | null
  test_plan?: string | null
  created_at: string
}

const ORDER: Kind[] = ['profile', 'venture', 'commitment', 'assumption', 'note']
const RETENTION = [
  { value: '', label: 'Keep until I delete it' },
  { value: '7', label: 'Delete after 7 days' },
  { value: '30', label: 'Delete after 30 days' },
  { value: '90', label: 'Delete after 90 days' },
  { value: '365', label: 'Delete after 1 year' },
]

function MemoryRow({ row, onChange, onDelete }: { row: Row; onChange: (r: Row) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(row.content)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(patch: Record<string, unknown>) {
    setBusy(true)
    setError('')
    try {
      onChange({ ...row, ...(await call(`/api/memories/${row.id}`, 'PATCH', patch)) })
      setEditing(false)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  async function remove() {
    setBusy(true)
    try {
      await call(`/api/memories/${row.id}`, 'DELETE')
      onDelete()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const states = STATES[row.kind]
  return (
    <li className="mem" data-testid="memory">
      {editing ? (
        <>
          <label className="sr-only" htmlFor={`m-${row.id}`}>Edit memory</label>
          <textarea id={`m-${row.id}`} rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </>
      ) : (
        <p className="mem-text">{row.content}</p>
      )}
      <div className="mem-meta">
        <span>Saved {formatDate(row.created_at)}</span>
        {states && (
          <select aria-label="Status" value={row.state ?? ''} disabled={busy} onChange={(e) => save({ state: e.target.value })}>
            {states.map((s) => (
              <option key={s} value={s}>{STATE_LABEL[s]}</option>
            ))}
          </select>
        )}
        {row.kind === 'commitment' && (
          <label className="due">
            <span>Due</span>
            <input type="date" aria-label="Due date" value={row.due_date ?? ''} disabled={busy}
              onChange={(e) => save({ due_date: e.target.value || null })} />
          </label>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="mem-actions">
        {editing ? (
          <>
            <button className="btn btn-primary btn-small" disabled={busy || !text.trim()} onClick={() => save({ content: text })}>Save</button>
            <button className="btn btn-small" onClick={() => { setEditing(false); setText(row.content) }}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn btn-small" onClick={() => setEditing(true)}>Edit</button>
            <button className="btn btn-small btn-danger" disabled={busy} onClick={remove}>Delete</button>
          </>
        )}
      </div>
    </li>
  )
}

export function MemoryManager({ initial, retention, reviewDay, email, today }: { initial: Row[]; retention: number | null; reviewDay: number; email: string; today: string }) {
  const router = useRouter()
  const [rows, setRows] = useState(initial)
  const [keep, setKeep] = useState(retention ? String(retention) : '')
  const [saved, setSaved] = useState('')
  const [day, setDay] = useState(String(reviewDay))
  const [daySaved, setDaySaved] = useState('')
  const [confirmAll, setConfirmAll] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [error, setError] = useState('')

  const pending = rows.filter((r) => r.status === 'proposed')
  const active = rows.filter((r) => r.status === 'active')

  async function saveRetention(value: string) {
    setKeep(value)
    setSaved('')
    try {
      await call('/api/settings', 'PUT', { retention_days: value ? Number(value) : null })
      setSaved('Saved.')
      if (value) {
        const cutoff = Date.now() - Number(value) * 86400000
        setRows((list) => list.filter((r) => Date.parse(r.created_at) >= cutoff))
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function saveDay(value: string) {
    setDay(value)
    setDaySaved('')
    try {
      await call('/api/settings', 'PUT', { review_day: Number(value) })
      setDaySaved('Saved.')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function deleteAll() {
    try {
      await call('/api/memories', 'DELETE')
      setRows([])
      setConfirmAll(false)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function deleteAccount() {
    try {
      await call('/api/account', 'DELETE', { confirm: confirmText })
      router.replace('/')
      router.refresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div>
      <div className="toolbar">
        <a className="btn btn-small" href="/api/export" download>Export all my data (JSON)</a>
        {active.length > 0 &&
          (confirmAll ? (
            <>
              <button className="btn btn-small btn-danger" onClick={deleteAll}>Yes, delete all {rows.length}</button>
              <button className="btn btn-small" onClick={() => setConfirmAll(false)}>Cancel</button>
            </>
          ) : (
            <button className="btn btn-small btn-danger" onClick={() => setConfirmAll(true)}>Delete all memories</button>
          ))}
      </div>
      {error && <p className="error" role="alert" style={{ marginTop: 12 }}>{error}</p>}

      {pending.length > 0 && (
        <section aria-labelledby="pending">
          <div className="section-title">
            <h2 id="pending">Waiting for your OK</h2>
            <span className="muted small">Not used in coaching until you approve. Deleted after 7 days if you do nothing.</span>
          </div>
          {pending.map((p) => (
            <HeardItem
              key={p.id}
              item={p}
              today={today}
              onDone={(s: SavedMemory | null) =>
                setRows((list) => (s ? list.map((r) => (r.id === p.id ? { ...r, ...s } : r)) : list.filter((r) => r.id !== p.id)))
              }
            />
          ))}
        </section>
      )}

      {ORDER.map((kind) => {
        const items = active.filter((r) => r.kind === kind)
        if (!items.length && (kind === 'note')) return null
        return (
          <section key={kind} aria-labelledby={`h-${kind}`}>
            <div className="section-title">
              <h2 id={`h-${kind}`}>{SECTION_LABEL[kind]}</h2>
              <span className="muted small">{items.length}</span>
            </div>
            {items.length ? (
              <ul className="mem-list">
                {items.map((r) => (
                  <MemoryRow
                    key={r.id}
                    row={r}
                    onChange={(n) => setRows((list) => list.map((x) => (x.id === n.id ? n : x)))}
                    onDelete={() => setRows((list) => list.filter((x) => x.id !== r.id))}
                  />
                ))}
              </ul>
            ) : (
              <p className="empty small">Nothing yet.</p>
            )}
          </section>
        )
      })}

      <section className="panel" style={{ marginTop: 40 }} aria-labelledby="review-day">
        <h2 id="review-day">Weekly review day</h2>
        <p className="muted small" style={{ margin: '4px 0 12px' }}>
          The day Kocha asks you to close the promises and tests that reached their date.
        </p>
        <div className="row">
          <label htmlFor="review-day-select" className="sr-only">Review day</label>
          <select id="review-day-select" value={day} onChange={(e) => saveDay(e.target.value)} style={{ maxWidth: 280 }}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </select>
          <span className="small muted" role="status">{daySaved}</span>
        </div>
      </section>

      <section className="panel" aria-labelledby="h-retention">
        <h2 id="h-retention">Keep memories for</h2>
        <p className="muted small" style={{ margin: '4px 0 12px' }}>
          Memories you have not changed for this long, and chat messages older than this, are deleted automatically. Checked every hour.
        </p>
        <div className="row">
          <label htmlFor="retention" className="sr-only">Retention</label>
          <select id="retention" value={keep} onChange={(e) => saveRetention(e.target.value)} style={{ maxWidth: 280 }}>
            {RETENTION.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <span className="small muted" role="status">{saved}</span>
        </div>
      </section>

      <section className="panel danger-zone" aria-labelledby="h-delete">
        <h2 id="h-delete">Delete my account</h2>
        <p className="muted small" style={{ margin: '4px 0 12px' }}>
          Deletes {email || "this guest session"} and everything linked to it: memories, chats and settings. This cannot be undone. Export first if you
          want a copy.
        </p>
        <label htmlFor="confirm-delete" className="small">Type DELETE to confirm</label>
        <div className="row">
          <input id="confirm-delete" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} style={{ maxWidth: 200 }} autoComplete="off" />
          <button className="btn btn-danger" disabled={confirmText !== 'DELETE'} onClick={deleteAccount}>Delete account</button>
        </div>
      </section>
    </div>
  )
}
