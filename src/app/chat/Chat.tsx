'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ProposalCard, type ProposalItem, type SavedMemory } from '@/components/ProposalCard'
import type { MemoryItem } from '@/lib/coach/types'
import { formatDate } from '@/lib/labels'

type Msg = { id: string; role: 'user' | 'assistant'; content: string; proposals?: ProposalItem[]; saved?: number }

const MAX = 4000
const STARTERS = [
  "Here is what I'm building and who it's for. Ask me the hard questions.",
  'I made a commitment last week and I did not keep it.',
  'Everyone I talk to loves my idea, so I am ready to build the full product.',
]

export function Chat(props: {
  conversationId: string | null
  initialMessages: Msg[]
  initialTable: MemoryItem[]
  pending: number
  offlineCoach: boolean
  today: string
}) {
  const [messages, setMessages] = useState<Msg[]>(props.initialMessages)
  const [conversationId, setConversationId] = useState(props.conversationId)
  const [table, setTable] = useState(props.initialTable)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [status, setStatus] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [input])

  function patchLast(fn: (m: Msg) => Msg) {
    setMessages((list) => list.map((m, i) => (i === list.length - 1 ? fn(m) : m)))
  }

  async function send(text: string) {
    const message = text.trim()
    if (!message || busy) return
    if (message.length > MAX) return setError(`Messages can be up to ${MAX} characters.`)
    setBusy(true)
    setError('')
    setStatus('Kocha is replying')
    setInput('')
    setMessages((list) => [...list, { id: `u${Date.now()}`, role: 'user', content: message }])

    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message, conversationId }),
    }).catch(() => null)

    if (!res || !res.ok || !res.body) {
      const body = res ? await res.json().catch(() => ({})) : {}
      setMessages((list) => list.slice(0, -1))
      setInput(message)
      setError(body.error ?? 'Could not reach Kocha. Check your connection and try again.')
      setBusy(false)
      setStatus('')
      return
    }

    setMessages((list) => [...list, { id: `a${Date.now()}`, role: 'assistant', content: '' }])
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.t === 'meta') {
          setConversationId(event.conversationId)
          if (event.mode === 'offline') setNotice("Today's spending limit is reached, so live coaching is paused until midnight UTC.")
          else if (event.mode === 'lean') setNotice('Kocha is in light mode today to stay within budget: shorter replies and no memory suggestions.')
          else if (event.remaining <= 5) setNotice(`${event.remaining} messages left today.`)
          else setNotice('')
        } else if (event.t === 'delta') {
          patchLast((m) => ({ ...m, content: m.content + event.text }))
        } else if (event.t === 'proposals' && event.items.length) {
          patchLast((m) => ({ ...m, proposals: event.items }))
        } else if (event.t === 'error') {
          setError(event.message)
        }
      }
    }
    setBusy(false)
    setStatus('Kocha replied')
    box.current?.focus()
  }

  function resolveProposal(msgId: string, propId: string, saved: SavedMemory | null) {
    setMessages((list) =>
      list.map((m) =>
        m.id === msgId
          ? { ...m, proposals: m.proposals?.filter((p) => p.id !== propId), saved: (m.saved ?? 0) + (saved ? 1 : 0) }
          : m,
      ),
    )
    if (saved && (saved.kind === 'commitment' || saved.kind === 'assumption')) setTable((t) => [...t, saved])
  }

  const commitments = table.filter((m) => m.kind === 'commitment')
  const assumptions = table.filter((m) => m.kind === 'assumption')
  const tableBody = (
    <>
      <div className="side-section">
        <h2>Open commitments</h2>
        {commitments.length ? (
          <ul>
            {commitments.map((c) => (
              <li key={c.id}>
                {c.content}
                {c.due_date && (
                  <div className={`tag ${c.due_date < props.today ? 'tag-overdue' : ''}`}>
                    {c.due_date < props.today ? 'Overdue' : 'Due'} {formatDate(c.due_date)}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">None yet. When you say you will do something, Kocha offers to track it.</p>
        )}
      </div>
      <div className="side-section">
        <h2>Not tested yet</h2>
        {assumptions.length ? (
          <ul>
            {assumptions.map((a) => (
              <li key={a.id}>{a.content}</li>
            ))}
          </ul>
        ) : (
          <p className="muted small">None yet. Kocha flags beliefs you state without evidence.</p>
        )}
      </div>
      {props.pending > 0 && (
        <p className="small" style={{ marginTop: 20 }}>
          <Link href="/memory">{props.pending} earlier suggestion{props.pending === 1 ? '' : 's'} waiting for your OK</Link>
        </p>
      )}
    </>
  )

  return (
    <div className="chat-layout">
      <div className="chat-main">
        <div className="chat-top">
          <h1 className="sr-only">Coach</h1>
          {props.offlineCoach ? (
            <p className="small muted">Demo mode: no AI key is set, so a rule-based offline coach replies.</p>
          ) : (
            <span />
          )}
          <a className="btn btn-small" href="/chat?new=1">
            New session
          </a>
        </div>
        {table.length > 0 && (
          <details className="mobile-table">
            <summary>
              On the table: {commitments.length} commitment{commitments.length === 1 ? '' : 's'}, {assumptions.length} to test
            </summary>
            {tableBody}
          </details>
        )}
        <div className="thread" aria-busy={busy}>
          {messages.length === 0 && (
            <div className="intro">
              <h2>What are you working on?</h2>
              <p className="muted">
                Tell Kocha about your venture, a decision you are stuck on, or a promise you made yourself. It will ask questions,
                push back where you are guessing, and offer to remember what matters.
              </p>
              <div className="starters">
                {STARTERS.map((s) => (
                  <button key={s} className="starter" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="msg-user">
                <span className="sr-only">You said: </span>
                {m.content}
              </div>
            ) : (
              <div key={m.id} className="msg-coach" data-testid="coach-message">
                <div className="who">Kocha</div>
                {m.content || <span className="muted">...</span>}
                {!!m.proposals?.length && (
                  <div className="proposals">
                    <p className="proposals-title">Kocha would like to remember (nothing is used until you approve):</p>
                    {m.proposals.map((p) => (
                      <ProposalCard key={p.id} item={p} onDone={(saved) => resolveProposal(m.id, p.id, saved)} />
                    ))}
                  </div>
                )}
                {!!m.saved && !m.proposals?.length && (
                  <p className="small muted" style={{ marginTop: 8 }}>
                    You approved {m.saved}. Kocha will remember {m.saved === 1 ? 'it' : 'them'}. <Link href="/memory">Review or edit</Link>
                  </p>
                )}
              </div>
            ),
          )}
          <div ref={end} />
        </div>
        <div className="composer">
          {notice && <p className="notice notice-warn" style={{ marginBottom: 10 }}>{notice}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              send(input)
            }}
          >
            <label htmlFor="message" className="sr-only">Message to Kocha</label>
            <textarea
              id="message"
              ref={box}
              rows={1}
              placeholder="Write to Kocha"
              value={input}
              maxLength={MAX + 500}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send(input)
                }
              }}
            />
            <button className="btn btn-primary" disabled={busy || !input.trim() || input.length > MAX}>
              Send
            </button>
          </form>
          <div className="composer-meta small">
            <span className="error" role="alert">{error}</span>
            {input.length > MAX - 500 && (
              <span className={input.length > MAX ? 'error' : 'muted'}>
                {input.length}/{MAX}
              </span>
            )}
          </div>
          <p className="sr-only" role="status">{status}</p>
        </div>
      </div>
      <aside className="side" aria-label="On the table">
        {tableBody}
      </aside>
    </div>
  )
}
