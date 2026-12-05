import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import { isAdmin, limits } from '@/lib/config'
import { daysAgoIso, todayUtc } from '@/lib/http'
import { getProvider } from '@/lib/llm'
import { adminClient } from '@/lib/supabase/admin'
import { currentUser } from '@/lib/supabase/server'

type DayRow = { day: string; turns: number; users: number; cost_usd: number; degraded: number; flagged: number }
type UserRow = {
  user_id: string | null
  email: string | null
  turns: number
  input_tokens: number
  output_tokens: number
  cost_usd: number
  last_seen: string
}

const usd = (n: number) => (n === 0 ? '$0' : n < 0.01 ? `$${n.toPrecision(2)}` : `$${n.toFixed(2)}`)

export default async function AdminPage() {
  const { user } = await currentUser()
  if (!user) redirect('/')
  if (!isAdmin(user.email)) notFound()

  const admin = adminClient()
  const since = daysAgoIso(30)
  const today = todayUtc()
  const [{ data: days }, { data: users }, { data: todayUsers }, { data: votes }] = await Promise.all([
    admin.rpc('admin_usage_by_day', { p_since: since }),
    admin.rpc('admin_usage_by_user', { p_since: since }),
    admin.rpc('admin_usage_by_user', { p_since: `${today}T00:00:00Z` }),
    admin.from('review_votes').select('winner'),
  ])
  const dayRows = (days ?? []) as DayRow[]
  const userRows = (users ?? []) as UserRow[]
  const todayRow = dayRows.find((d) => d.day === today)
  const spentToday = Number(todayRow?.cost_usd ?? 0)
  const turns30 = dayRows.reduce((s, d) => s + Number(d.turns), 0)
  const cost30 = dayRows.reduce((s, d) => s + Number(d.cost_usd), 0)
  const maxCost = Math.max(...dayRows.map((d) => Number(d.cost_usd)), 0.000001)
  const tally = { baseline: 0, candidate: 0, tie: 0 }
  for (const v of (votes ?? []) as { winner: keyof typeof tally }[]) tally[v.winner]++
  const provider = getProvider()

  return (
    <>
      <Header email={user.email} current="admin" />
      <main className="page">
        <div className="page-head">
          <h1>Usage and cost</h1>
          <p className="muted">
            Model {provider.chatModel} ({provider.name === 'fake' ? 'offline coach, no cost' : 'OpenAI'}). Caps: {limits.dailyMessages}{' '}
            messages per user per day, {limits.perMinute} per minute, {usd(limits.dailyBudgetUsd)} total spend per day. Days are UTC.
          </p>
        </div>

        <div className="kpis">
          <div className="kpi">
            Spent today<b>{usd(spentToday)}</b>
            {Math.round((spentToday / limits.dailyBudgetUsd) * 100)}% of daily budget
          </div>
          <div className="kpi">
            Turns today<b>{todayRow?.turns ?? 0}</b>
            {((todayUsers ?? []) as UserRow[]).filter((u) => u.user_id).length} active users
          </div>
          <div className="kpi">
            Last 30 days<b>{usd(cost30)}</b>
            {turns30} turns
          </div>
          <div className="kpi">
            Cost per turn<b>{usd(turns30 ? cost30 / turns30 : 0)}</b>
            30-day average
          </div>
          <div className="kpi">
            Flagged today<b>{todayRow?.flagged ?? 0}</b>
            injection or flattery guard
          </div>
          <div className="kpi">
            Degraded today<b>{todayRow?.degraded ?? 0}</b>
            light or paused turns
          </div>
        </div>

        <h2 style={{ marginBottom: 10 }}>By day</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Day</th>
                <th className="num">Turns</th>
                <th className="num">Users</th>
                <th className="num">Cost</th>
                <th style={{ width: '30%' }}>
                  <span className="sr-only">Cost bar</span>
                </th>
                <th className="num">Degraded</th>
                <th className="num">Flagged</th>
              </tr>
            </thead>
            <tbody>
              {dayRows.length ? (
                dayRows.map((d) => (
                  <tr key={d.day}>
                    <td>{d.day}</td>
                    <td className="num">{d.turns}</td>
                    <td className="num">{d.users}</td>
                    <td className="num">{usd(Number(d.cost_usd))}</td>
                    <td>
                      <div className="bar" style={{ width: `${(Number(d.cost_usd) / maxCost) * 100}%` }} />
                    </td>
                    <td className="num">{d.degraded}</td>
                    <td className="num">{d.flagged}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="muted">No usage yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <h2 style={{ marginBottom: 10 }}>Top 25 users by cost, last 30 days</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th className="num">Turns</th>
                <th className="num">Tokens in</th>
                <th className="num">Tokens out</th>
                <th className="num">Cost</th>
                <th>Last seen (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {userRows.length ? (
                userRows.slice(0, 25).map((u) => (
                  <tr key={u.user_id ?? 'deleted'}>
                    <td>{u.email ?? <span className="muted">{u.user_id ? "guest" : "deleted accounts"}</span>}</td>
                    <td className="num">{u.turns}</td>
                    <td className="num">{Number(u.input_tokens).toLocaleString('en')}</td>
                    <td className="num">{Number(u.output_tokens).toLocaleString('en')}</td>
                    <td className="num">{usd(Number(u.cost_usd))}</td>
                    <td>{new Date(u.last_seen).toISOString().slice(0, 16).replace('T', ' ')}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="muted">No usage yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <h2 style={{ marginBottom: 10 }}>Blind review</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          Votes so far: candidate {tally.candidate}, baseline {tally.baseline}, tie {tally.tie}.
        </p>
        <Link className="btn" href="/review">
          Open blind A/B review
        </Link>
      </main>
    </>
  )
}
