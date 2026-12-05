// Runs against the local Supabase stack (npm run db:start). Two real accounts, signed in by email code.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadKnown, loadRelated } from '@/lib/coach/context'
import { fakeEmbedding, fakeProvider } from '@/lib/llm/fake'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
const anon = () => createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } })

type Founder = { id: string; email: string; db: SupabaseClient }

const created: string[] = []

async function founder(label: string): Promise<Founder> {
  const email = `iso-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@kocha.test`
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true })
  if (error) throw error
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const db = anon()
  const { error: e2 } = await db.auth.verifyOtp({ email, token: link.properties!.email_otp, type: 'email' })
  if (e2) throw e2
  created.push(data.user.id)
  return { id: data.user.id, email, db }
}

const vec = (t: string) => JSON.stringify(fakeEmbedding(t))
const SECRET = 'Project Nyati revenue 42000 USD from Zanzibar hotels'

let a: Founder
let b: Founder
let aMemory: string
let aGuess: string
let aConversation: string

beforeAll(async () => {
  a = await founder('a')
  b = await founder('b')
  const { data: m, error } = await admin
    .from('memories')
    .insert({ user_id: a.id, kind: 'venture', content: SECRET, status: 'active', embedding: vec(SECRET) })
    .select('id')
    .single()
  if (error) throw error
  aMemory = m.id
  const { data: guess } = await admin
    .from('memories')
    .insert({ user_id: a.id, kind: 'assumption', content: 'Hotels will pay for lamps', status: 'active', state: 'testing', test_plan: 'Fewer than 2 of 5 hotels order' })
    .select('id')
    .single()
  aGuess = guess!.id
  const { error: evErr } = await admin.from('memory_events').insert({ user_id: a.id, memory_id: aGuess, type: 'evidence', stance: 'for', note: 'Nyati evidence from Zanzibar' })
  if (evErr) throw evErr
  const { data: c } = await admin.from('conversations').insert({ user_id: a.id }).select('id').single()
  aConversation = c!.id
  await admin.from('messages').insert({ user_id: a.id, conversation_id: aConversation, role: 'user', content: 'private chat from A' })
  await a.db.from('profiles').upsert({ user_id: a.id, retention_days: 30 })
  await admin.from('review_votes').insert({ user_id: a.id, case_id: 'x', winner: 'tie' })
  await admin.from('usage_events').insert({ user_id: a.id, kind: 'chat', model: 'fake-coach', input_tokens: 10 })
})

// runs even when a test fails, so no test account or reserved spend is left behind
afterAll(async () => {
  for (const id of created) {
    await admin.from('usage_events').delete().eq('user_id', id)
    await admin.auth.admin.deleteUser(id)
  }
})

describe('user B cannot read user A', () => {
  it.each(['memories', 'memory_events', 'conversations', 'messages', 'profiles', 'review_votes', 'usage_events'])('%s is empty for B', async (table) => {
    const { data, error } = await b.db.from(table).select('*')
    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('A can read their own rows', async () => {
    const { data } = await a.db.from('memories').select('content').eq('id', aMemory)
    expect(data).toEqual([{ content: SECRET }])
    const { data: events } = await a.db.from('memory_events').select('note')
    expect(events).toEqual([{ note: 'Nyati evidence from Zanzibar' }])
  })

  it('vector search never returns A memories to B, even with the exact embedding', async () => {
    const { data, error } = await b.db.rpc('match_memories', { query_embedding: vec(SECRET), match_count: 20 })
    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('the app context loader as B sees nothing of A', async () => {
    const known = await loadKnown(b.db)
    const related = await loadRelated(b.db, fakeProvider(), SECRET)
    expect(JSON.stringify([known, related])).not.toContain('Nyati')
  })

  it('signed-out clients get nothing', async () => {
    const { data } = await anon().from('memories').select('*')
    expect(data ?? []).toEqual([])
  })
})

describe('user B cannot change user A', () => {
  it('cannot update or delete A memory', async () => {
    const up = await b.db.from('memories').update({ content: 'hacked' }).eq('id', aMemory).select('id')
    const del = await b.db.from('memories').delete().eq('id', aMemory).select('id')
    expect(up.data ?? []).toEqual([])
    expect(del.data).toEqual([])
    const { data } = await admin.from('memories').select('content').eq('id', aMemory).single()
    expect(data!.content).toBe(SECRET)
  })

  it('cannot plant a memory in A account', async () => {
    const { error } = await b.db.from('memories').insert({ user_id: a.id, kind: 'note', content: 'planted', status: 'active' })
    expect(error).not.toBeNull()
    const { count } = await admin.from('memories').select('id', { count: 'exact', head: true }).eq('user_id', a.id)
    expect(count).toBe(2)
  })

  it('cannot add, change or delete evidence on A guesses', async () => {
    const asB = await b.db.from('memory_events').insert({ memory_id: aGuess, user_id: b.id, type: 'evidence', stance: 'against', note: 'planted' })
    const asA = await b.db.from('memory_events').insert({ memory_id: aGuess, user_id: a.id, type: 'evidence', stance: 'against', note: 'planted' })
    const upd = await b.db.from('memory_events').update({ note: 'changed' }).eq('memory_id', aGuess).select('id')
    const del = await b.db.from('memory_events').delete().eq('memory_id', aGuess).select('id')
    expect(asB.error).not.toBeNull()
    expect(asA.error).not.toBeNull()
    expect(upd.data ?? []).toEqual([])
    expect(del.data).toEqual([])
    const { count } = await admin.from('memory_events').select('id', { count: 'exact', head: true }).eq('memory_id', aGuess)
    expect(count).toBe(1)
  })

  it('cannot add a message to A conversation, even under its own user id', async () => {
    const own = await b.db.from('messages').insert({ conversation_id: aConversation, role: 'assistant', content: 'planted' })
    const asA = await b.db.from('messages').insert({ conversation_id: aConversation, user_id: a.id, role: 'assistant', content: 'planted' })
    expect(own.error).not.toBeNull()
    expect(asA.error).not.toBeNull()
  })

  it('cannot write usage, reset caps or read admin metrics', async () => {
    const ins = await b.db.from('usage_events').insert({ user_id: b.id, kind: 'chat', model: 'x', cost_usd: -100 })
    const del = await b.db.from('usage_events').delete().eq('user_id', b.id)
    const gate = await b.db.rpc('begin_turn', { p_user: b.id, p_daily_cap: 999, p_per_minute: 999, p_budget: 999 })
    const metrics = await b.db.rpc('admin_usage_by_user', { p_since: '2000-01-01' })
    const purge = await b.db.rpc('purge_expired')
    expect(ins.error).not.toBeNull()
    expect(del.error).not.toBeNull()
    expect(gate.error).not.toBeNull()
    expect(metrics.error).not.toBeNull()
    expect(purge.error).not.toBeNull()
  })
})

describe('caps, retention and deletion', () => {
  it('per-minute cap blocks the next turn', async () => {
    const f = await founder('cap')
    const call = () => admin.rpc('begin_turn', { p_user: f.id, p_daily_cap: 10, p_per_minute: 2, p_budget: 1 })
    expect((await call()).data.allowed).toBe(true)
    expect((await call()).data.allowed).toBe(true)
    expect((await call()).data).toEqual({ allowed: false, reason: 'rate' })
    await admin.from('usage_events').delete().eq('user_id', f.id)
    await admin.auth.admin.deleteUser(f.id)
  })

  it('retention purge deletes only data older than the chosen window', async () => {
    const f = await founder('ret')
    await f.db.from('profiles').upsert({ user_id: f.id, retention_days: 7 })
    const old = new Date(Date.now() - 8 * 86400000).toISOString()
    await admin.from('memories').insert({ user_id: f.id, kind: 'note', content: 'fresh', status: 'active' })
    const { error } = await admin.from('memories').insert({ user_id: f.id, kind: 'note', content: 'stale', status: 'active', created_at: old, updated_at: old })
    // recently edited, so it counts as fresh even though it was created long ago
    await admin.from('memories').insert({ user_id: f.id, kind: 'note', content: 'edited', status: 'active', created_at: old })
    expect(error).toBeNull()
    await admin.rpc('purge_expired')
    const { data } = await f.db.from('memories').select('content')
    expect(data?.map((m) => m.content).sort()).toEqual(['edited', 'fresh'])
    await admin.from('usage_events').delete().eq('user_id', f.id)
    await admin.auth.admin.deleteUser(f.id)
  })

  it('account deletion removes every row and keeps only anonymous cost totals', async () => {
    const f = await founder('del')
    const { data: mine } = await admin.from('memories').insert({ user_id: f.id, kind: 'commitment', content: 'mine', status: 'active', state: 'open' }).select('id').single()
    await admin.from('memory_events').insert({ user_id: f.id, memory_id: mine!.id, type: 'review', verdict: 'missed' })
    const { data: c } = await admin.from('conversations').insert({ user_id: f.id }).select('id').single()
    await admin.from('messages').insert({ user_id: f.id, conversation_id: c!.id, role: 'user', content: 'hello' })
    await f.db.from('profiles').upsert({ user_id: f.id, retention_days: 30 })
    const { data: ev } = await admin.from('usage_events').insert({ user_id: f.id, kind: 'chat', model: 'm' }).select('id').single()

    await admin.auth.admin.deleteUser(f.id)

    for (const table of ['memories', 'memory_events', 'conversations', 'messages', 'profiles', 'review_votes', 'usage_events']) {
      const { count } = await admin.from(table).select('*', { count: 'exact', head: true }).eq('user_id', f.id)
      expect(count, table).toBe(0)
    }
    const { data: usage } = await admin.from('usage_events').select('user_id').eq('id', ev!.id).single()
    expect(usage!.user_id).toBeNull()
  })
})

describe('server-only writes, consent and budget', () => {
  it('a founder cannot write memories, messages or votes straight from the browser', async () => {
    const mem = await a.db.from('memories').insert({ user_id: a.id, kind: 'note', content: 'direct', status: 'active' })
    const upd = await a.db.from('memories').update({ content: 'changed' }).eq('id', aMemory)
    const msg = await a.db.from('messages').insert({ user_id: a.id, conversation_id: aConversation, role: 'assistant', content: 'x' })
    const vote = await a.db.from('review_votes').insert({ user_id: a.id, case_id: 'y', winner: 'candidate' })
    const ev = await a.db.from('memory_events').insert({ user_id: a.id, memory_id: aGuess, type: 'evidence', stance: 'for', note: 'self-made' })
    for (const r of [mem, upd, msg, vote, ev]) expect(r.error).not.toBeNull()
    const del = await a.db.from('memories').delete().eq('id', 'ffffffff-ffff-ffff-ffff-ffffffffffff').select('id')
    expect(del.error).toBeNull()
  })

  it('pending proposals never reach the prompt and expire after 7 days', async () => {
    const f = await founder('prop')
    await admin.from('memories').insert({ user_id: f.id, kind: 'note', content: 'approved note', status: 'active' })
    await admin.from('memories').insert({ user_id: f.id, kind: 'venture', content: 'pending venture', status: 'proposed' })
    const old = new Date(Date.now() - 8 * 86400000).toISOString()
    await admin.from('memories').insert({ user_id: f.id, kind: 'note', content: 'stale proposal', status: 'proposed', created_at: old })
    const k = await loadKnown(f.db)
    expect(k.all.map((m) => m.content)).toContain('pending venture')
    expect(k.active.map((m) => m.content)).toEqual(['approved note'])
    expect(JSON.stringify(k.memories)).not.toContain('pending')
    await admin.rpc('purge_expired')
    const { data } = await f.db.from('memories').select('content').order('content')
    expect(data).toEqual([{ content: 'approved note' }, { content: 'pending venture' }])
    await admin.from('usage_events').delete().eq('user_id', f.id)
    await admin.auth.admin.deleteUser(f.id)
  })

  // Only checks this test's own row: today's total is shared with any other run, so the
  // budget arithmetic is tested in supabase/tests/budget.test.sql inside one snapshot.
  it('a pending turn reserves its estimated cost on its own usage row', async () => {
    const f = await founder('budget')
    const { data: gate } = await admin.rpc('begin_turn', { p_user: f.id, p_daily_cap: 10, p_per_minute: 10, p_budget: 1000 })
    const { data: row } = await admin.from('usage_events').select('cost_usd, model, user_id').eq('id', gate.event_id).single()
    expect(row).toEqual({ cost_usd: 0.005, model: 'pending', user_id: f.id })
    await admin.from('usage_events').delete().eq('user_id', f.id)
    await admin.auth.admin.deleteUser(f.id)
  })

  it('embedding calls are capped per minute', async () => {
    const f = await founder('embed')
    const call = () => admin.rpc('begin_embed', { p_user: f.id, p_per_minute: 2, p_daily_cap: 100, p_budget: 1000 })
    expect((await call()).data).not.toBeNull()
    expect((await call()).data).not.toBeNull()
    expect((await call()).data).toBeNull()
    await admin.from('usage_events').delete().eq('user_id', f.id)
    await admin.auth.admin.deleteUser(f.id)
  })

  it('embedding calls stop when the global daily budget is spent', async () => {
    const f = await founder('embed-budget')
    const { data } = await admin.rpc('begin_embed', { p_user: f.id, p_per_minute: 20, p_daily_cap: 200, p_budget: 0 })
    expect(data).toBeNull()
    await admin.auth.admin.deleteUser(f.id)
  })
})
