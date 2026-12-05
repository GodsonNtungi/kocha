# Architecture

One Next.js app on Vercel, one Supabase project, one OpenAI project.

```mermaid
flowchart LR
  B[Browser / installed PWA] -->|publishable key, own session| SA[Supabase Auth: email code]
  B -->|cookies| N[Next.js on Vercel]
  N -->|user client: RLS applies| DB[(Postgres + pgvector)]
  N -->|secret key: usage, caps, admin, account deletion| DB
  N -->|provider interface| O[OpenAI: chat + embeddings]
  N -.->|tests and no-key mode| F[Offline rule-based provider]
  CRON[pg_cron, hourly] -->|purge_expired| DB
```

## A coach turn

`POST /api/chat` in `src/app/api/chat/route.ts`:

1. Check the session (`auth.getUser`), the body size and the message length (4,000 characters).
2. `begin_turn` in Postgres, as one locked step: per-minute limit, daily message cap, today's total spend. It reserves a usage row and returns a mode: `full`, `lean` (80% of budget) or `offline` (budget spent).
3. Load the founder's memories with the founder's own client, so RLS applies.
4. In parallel: embed the message and search approved notes (`match_memories`), run the critic step (`analyze`), and load recent history.
5. Build the prompt: system rules, then one system message with the memory and the critic's notes as escaped JSON inside `<memory>` and `<notes>` tags, then history, then the founder's message.
6. Stream the reply through the flattery guard as newline-delimited JSON events: `meta`, `delta`, `proposals`, `done`.
7. Save both messages and the memory proposals (status `proposed`), then write tokens, cost and flags to the usage row.

The critic step does two jobs in one small call: it proposes what to remember and lists claims that need pushback. Its pushback goes to the coach before the reply starts, so the reply can still stream.

## Memory

All memory lives in one `memories` table with a `kind`:

| kind | extra fields | used how |
| --- | --- | --- |
| profile, venture | | always in the prompt |
| commitment | `state` open/done/dropped, `due_date` | open ones always in the prompt, overdue ones marked |
| assumption | `state` unverified/verified/disproved | unverified ones always in the prompt |
| note | | only when vector search finds it relevant |

Every row has an `embedding` (1536 numbers) computed when it is approved or edited. One table with typed columns is simpler than five tables and keeps one RLS policy, one export and one delete path.

Consent: the critic only creates rows with status `proposed`. They are never put in the prompt. The founder approves (status `active`, embedding computed), edits, or rejects (row deleted). Proposals that repeat a stored memory are dropped.

Retention: `profiles.retention_days`. The settings route deletes older rows right away, and an hourly `pg_cron` job runs `purge_expired()` for everyone.

Account deletion: every table references `auth.users` with `on delete cascade`, so deleting the auth user deletes everything. Usage rows keep only token counts and cost, with the user link set to null.

## Why Next.js route handlers, not Supabase Edge Functions

- One codebase and one deploy. The coach logic, the guards, the evals and the tests share the same TypeScript modules.
- Streaming works out of the box on Vercel.
- The evals and unit tests import the exact code the route runs. With Edge Functions (Deno) that code would live in a second runtime.

Edge Functions would make sense for work that must sit next to the database, like webhooks. Nothing here needs that.

## Provider interface

`src/lib/llm/types.ts` defines `streamChat`, `json` and `embed`. Two implementations:

- `openai.ts`: the official SDK. Model, embedding model and reasoning effort come from env.
- `fake.ts`: deterministic rules and hashed word embeddings. Used when there is no key, in all end-to-end tests and in CI evals.

## Keys and clients

| Client | Key | Where | Used for |
| --- | --- | --- | --- |
| browser | publishable | browser | sign-in only |
| user client | publishable + session cookie | server | every read and write of founder data |
| admin client | secret | server only (`import 'server-only'`) | caps, usage writes, admin metrics, account deletion |

## Cost tracking

`src/lib/llm/pricing.ts` turns token counts into dollars. One `usage_events` row per turn holds the sum of the embedding, critic and reply calls. Unknown models are priced high on purpose, so the caps err on the safe side. `/admin` reads two security-definer functions that only the secret key can call.
