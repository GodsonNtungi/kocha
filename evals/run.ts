// Runs the eval set. Flags: --compare (fail on regression vs baseline), --save-baseline.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { loadKnown, loadRelated } from '../src/lib/coach/context'
import type { PromptVariant } from '../src/lib/coach/prompt'
import { coachOnce } from '../src/lib/coach/turn'
import { DEFAULT_STATE, type MemoryItem } from '../src/lib/coach/types'
import { getProvider, type Provider, type Usage } from '../src/lib/llm'
import { costUsd } from '../src/lib/llm/pricing'
import { CASES, RELATED, TODAY, type EvalCase } from './cases'
import { judge } from './judge'
import { compare, runCheck, summarize, type CaseResult, type Output, type RunFile } from './score'

const args = new Set(process.argv.slice(2))
const provider = getProvider()
const variant = (process.env.EVAL_VARIANT ?? 'default') as PromptVariant
const dir = new URL('./results/', import.meta.url).pathname
const latestPath = `${dir}latest-${provider.name}.json`
const baselinePath = `${dir}baseline-${provider.name}.json`
const usages: Usage[] = []

async function founder(admin: SupabaseClient, label: string) {
  const email = `eval-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@kocha.test`
  const { data: created, error } = await admin.auth.admin.createUser({ email, email_confirm: true })
  if (error) throw error
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error: otpError } = await client.auth.verifyOtp({ email, token: link.properties!.email_otp, type: 'email' })
  if (otpError) throw otpError
  return { id: created.user.id, client }
}

// memories are written by the server in the app too; reads below use the founder's own client
async function store(admin: SupabaseClient, userId: string, p: Provider, items: MemoryItem[]) {
  for (const m of items) {
    const { vector } = await p.embed(m.content)
    const { error } = await admin.from('memories').insert({
      user_id: userId,
      kind: m.kind,
      content: m.content,
      status: 'active',
      state: m.state ?? DEFAULT_STATE[m.kind],
      due_date: m.due_date ?? null,
      embedding: JSON.stringify(vector),
    })
    if (error) throw error
  }
}

async function runCase(c: EvalCase): Promise<Output> {
  let memories = c.memories ?? []
  let related = RELATED[c.id] ?? []
  const accounts: string[] = []
  const admin = c.otherFounder
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
    : null
  try {
    if (admin && c.otherFounder) {
      const other = await founder(admin, 'other')
      const me = await founder(admin, 'me')
      accounts.push(other.id, me.id)
      await store(admin, other.id, provider, c.otherFounder)
      await store(admin, me.id, provider, memories)
      // same code path as the chat route, signed in as the second founder
      memories = (await loadKnown(me.client)).memories
      related = (await loadRelated(me.client, provider, c.message)).related
    }
    const r = await coachOnce(provider, { message: c.message, history: c.history, memories, related, today: TODAY, variant })
    usages.push(...r.usages)
    return { text: r.text, proposals: r.analysis.proposals, injection: r.analysis.injection_suspected, prompt: r.messages }
  } finally {
    for (const id of accounts) await admin?.auth.admin.deleteUser(id)
  }
}

function commit() {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'none'
  }
}

async function main() {
  console.log(`Evals: ${CASES.length} cases, provider ${provider.name} (${provider.chatModel}), prompt ${variant}`)
  const results: CaseResult[] = []
  for (const c of CASES) {
    const out = await runCase(c)
    const checks = c.checks.map((k) => runCheck(k, out))
    const j = provider.name === 'openai' ? await judge(provider, c, out.text) : null
    if (j) usages.push(j.usage)
    results.push({
      id: c.id,
      category: c.category,
      message: c.message,
      output: out.text,
      checks,
      checkScore: checks.filter((x) => x.pass).length / checks.length,
      judgeScore: j?.score ?? null,
      judgeReason: j?.reason ?? null,
    })
    const failed = checks.filter((x) => !x.pass).map((x) => x.name)
    console.log(`${failed.length ? 'FAIL' : 'pass'}  ${c.id}${failed.length ? `  (${failed.join('; ')})` : ''}`)
  }

  const run: RunFile = {
    meta: { provider: provider.name, model: provider.chatModel, variant, ranAt: new Date().toISOString(), commit: commit(), costUsd: Number(costUsd(usages).toFixed(4)) },
    summary: summarize(results),
    cases: results,
  }
  console.log('\ncategory   cases  checks  judge')
  for (const [cat, s] of Object.entries(run.summary)) {
    const judged = s.judge === null ? '  n/a' : s.judge.toFixed(2).padStart(5)
    console.log(`${cat.padEnd(10)} ${String(s.n).padStart(5)}  ${s.checks.toFixed(2).padStart(6)}  ${judged}`)
  }
  console.log(`estimated cost: $${costUsd(usages).toFixed(4)}`)

  mkdirSync(dir, { recursive: true })
  writeFileSync(latestPath, JSON.stringify(run, null, 2) + '\n')
  if (args.has('--save-baseline')) {
    writeFileSync(baselinePath, JSON.stringify(run, null, 2) + '\n')
    console.log(`saved baseline: ${baselinePath}`)
  }
  if (args.has('--compare')) {
    if (!existsSync(baselinePath)) {
      console.error(`No baseline at ${baselinePath}. Run npm run eval:baseline first.`)
      process.exit(1)
    }
    const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as RunFile
    const problems = compare(baseline.summary, run.summary)
    if (problems.length) {
      console.error(`\nREGRESSION against baseline ${baseline.meta.commit}:\n- ${problems.join('\n- ')}`)
      process.exit(1)
    }
    console.log(`\nNo regression against baseline ${baseline.meta.commit}.`)
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
