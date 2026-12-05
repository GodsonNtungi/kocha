import { analyze, type Analysis } from '@/lib/coach/analyze'
import { loadKnown, loadRelated } from '@/lib/coach/context'
import { cleanText, looksLikeInjection } from '@/lib/coach/guard'
import { buildMessages } from '@/lib/coach/prompt'
import { estimateUsage, offlineReply, reply } from '@/lib/coach/turn'
import { DEFAULT_STATE, type Mode } from '@/lib/coach/types'
import { limits } from '@/lib/config'
import { fail, isUuid, readBody, todayUtc } from '@/lib/http'
import { getProvider, type ChatMessage, type Usage } from '@/lib/llm'
import { adminClient } from '@/lib/supabase/admin'
import { currentUser } from '@/lib/supabase/server'
import { finishTurn } from '@/lib/usage'

export const maxDuration = 60

const RATE = 'You are sending messages very fast. Wait a minute and try again.'
const DAILY = `You have reached today's limit of ${limits.dailyMessages} messages. It resets at midnight UTC.`
const GUEST_DAILY = `Guest sessions get ${limits.guestDailyMessages} messages a day. Add your email above to keep going and keep your memory.`

export async function POST(req: Request) {
  const { supabase, user } = await currentUser()
  if (!user) return fail(401, 'Sign in first.')

  const body = await readBody(req, limits.messageChars * 4 + 1000)
  if (!body || typeof body.message !== 'string') return fail(400, 'Send a message.')
  if (body.message.length > limits.messageChars) return fail(413, `Messages can be up to ${limits.messageChars} characters.`)
  const message = cleanText(body.message, limits.messageChars)
  if (!message) return fail(400, 'Send a message.')

  const { data: gate, error: gateError } = await adminClient().rpc('begin_turn', {
    p_user: user.id,
    p_daily_cap: user.is_anonymous ? limits.guestDailyMessages : limits.dailyMessages,
    p_per_minute: limits.perMinute,
    p_budget: limits.dailyBudgetUsd,
  })
  if (gateError || !gate) return fail(500, 'Could not start this turn.')
  if (!gate.allowed) return fail(429, gate.reason === 'rate' ? RATE : user.is_anonymous ? GUEST_DAILY : DAILY)
  const mode = gate.mode as Mode
  const eventId = gate.event_id as number

  // reads use the founder's client (RLS); writes go through the server key, scoped to this user
  const db = adminClient()
  let conversationId = isUuid(body.conversationId) ? body.conversationId : null
  if (conversationId) {
    const { data } = await supabase.from('conversations').select('id').eq('id', conversationId).maybeSingle()
    if (!data) conversationId = null
  }
  if (!conversationId) {
    const { data, error } = await db.from('conversations').insert({ user_id: user.id }).select('id').single()
    if (error) return fail(500, 'Could not start a conversation.')
    conversationId = data.id as string
  }

  const provider = getProvider()
  const today = todayUtc()
  const { all, active, memories } = await loadKnown(supabase)
  const [ctx, { data: historyRows }, analysisRes] = await Promise.all([
    mode === 'offline' ? Promise.resolve({ related: [], usage: null }) : loadRelated(supabase, provider, message),
    supabase.from('messages').select('role, content').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(limits.historyMessages),
    mode === 'full' ? analyze(provider, message, active, today, all).then((a) => a, () => null) : Promise.resolve(null),
  ])
  const related = ctx.related
  const history = ((historyRows ?? []) as { role: 'user' | 'assistant'; content: string }[]).reverse()
  await db.from('messages').insert({ conversation_id: conversationId, user_id: user.id, role: 'user', content: message })

  const usages: Usage[] = ctx.usage ? [ctx.usage] : []
  const flags: string[] = []
  let analysis: Omit<Analysis, 'usage'> = { proposals: [], pushback: [], injection_suspected: looksLikeInjection(message) }
  if (analysisRes) {
    const { usage, ...rest } = analysisRes
    if (usage) usages.push(usage)
    analysis = rest
  } else if (mode === 'full') flags.push('analyze_failed')
  if (analysis.injection_suspected) flags.push('injection_suspected')

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        } catch {
          // the browser went away; keep going so the turn is saved and billed
        }
      }
      send({ t: 'meta', conversationId, mode, remaining: gate.remaining })
      let text = ''
      let prompt: ChatMessage[] = []
      let replied = false
      try {
        if (mode === 'offline') {
          text = offlineReply(memories)
          send({ t: 'delta', text })
        } else {
          prompt = buildMessages({
            today,
            memories,
            related,
            notes: { pushback: analysis.pushback, injection_suspected: analysis.injection_suspected },
            history,
            message,
          })
          const gen = reply(provider, prompt, mode === 'lean' ? limits.leanReplyTokens : limits.maxReplyTokens)
          let step = await gen.next()
          while (!step.done) {
            text += step.value
            send({ t: 'delta', text: step.value })
            step = await gen.next()
          }
          replied = true
          usages.push(step.value.usage)
          flags.push(...step.value.flags)
        }
        if (text.trim()) {
          await db.from('messages').insert({ conversation_id: conversationId, user_id: user.id, role: 'assistant', content: text.slice(0, 8000) })
        }
        let proposals: unknown[] = []
        if (analysis.proposals.length) {
          const { data } = await db
            .from('memories')
            .insert(analysis.proposals.map((p) => ({ ...p, user_id: user.id, status: 'proposed', state: DEFAULT_STATE[p.kind] })))
            .select('id, kind, content, due_date, test_plan')
          proposals = data ?? []
        }
        send({ t: 'proposals', items: proposals })
        send({ t: 'done' })
      } catch (err) {
        flags.push('error')
        if (!replied && prompt.length) usages.push(estimateUsage(provider.chatModel, prompt, text))
        console.error('chat turn failed', err instanceof Error ? err.message : 'unknown')
        send({ t: 'error', message: 'Kocha could not finish this reply. Please try again.' })
      } finally {
        await finishTurn(eventId, provider.chatModel, usages, flags)
        try {
          controller.close()
        } catch {}
      }
    },
  })

  return new Response(stream, {
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' },
  })
}
