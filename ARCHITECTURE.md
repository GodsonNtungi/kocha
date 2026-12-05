# Architecture

One Next.js app on Vercel, one Supabase project (auth and Postgres with pgvector), and OpenAI behind a small provider interface. There is no other backend.

The server functions run in Vercel's Dublin region (`vercel.json`), next to the Supabase project in eu-west-1. A page like `/chat` makes several auth and database calls in a row, so a function on the other side of the Atlantic adds about a second to every page.

```mermaid
flowchart LR
  B[Browser / installed PWA] -->|sign in with email code| SA[Supabase Auth]
  B -->|session cookie| N[Next.js route handlers on Vercel]
  N -->|reads as the founder: RLS applies| DB[(Postgres + pgvector)]
  N -->|secret key: checked writes, caps, usage, admin, account deletion| DB
  N -->|provider interface| O[OpenAI: chat + embeddings]
  N -.->|no key, tests| F[Offline rule-based provider]
  CRON[pg_cron, hourly] -->|purge_expired| DB
```

## Components

| Part | Where | What it does |
| --- | --- | --- |
| Pages | `src/app/page.tsx`, `chat/`, `ledger/`, `weekly/`, `memory/`, `admin/`, `review/` | Landing and sign-in, coach chat with one-tap actions and check-ins, ledger of promises and guesses, weekly review, memory manager, admin usage page, blind A/B review |
| Route guard | `src/proxy.ts` | Sends signed-out visitors away from private pages and refreshes the sign-in cookie |
| API routes | `src/app/api/*` | `chat` (one coach turn), `memories` and `memories/[id]` (approve, edit, change state, start a test, delete), `memories/[id]/events` (evidence on a guess, review answer on a promise), `export`, `settings` (retention, review day), `account` (delete), `review` (A/B votes) |
| Coach logic | `src/lib/coach/` | `analyze.ts` critic step, `prompt.ts` prompt and memory block, `guard.ts` injection and flattery guards, `turn.ts` reply and offline reply, `context.ts` memory loading |
| Ledger rules | `src/lib/ledger.ts`, `src/lib/use-ledger.ts` | Pure rules shared by server and browser: kept and missed record, how-sure meter, review queue, due labels, date choices. The hook keeps the browser copy in step with the API |
| Providers | `src/lib/llm/` | `openai.ts` and `fake.ts` behind one interface, `pricing.ts` cost per model |
| Database clients | `src/lib/supabase/` | `server.ts` acts as the signed-in founder, `admin.ts` uses the secret key (server only), `browser.ts` for sign-in |
| Database | `supabase/migrations/` | Tables, RLS policies, cap functions, admin report functions, the retention job |
| PWA | `src/app/manifest.ts`, `public/sw.js` | Installable app. The service worker only serves an offline page; it never caches API calls |

## A chat turn

`POST /api/chat` with `{ message, conversationId? }` in `src/app/api/chat/route.ts`. The reply streams back as one JSON event per line: `meta`, `delta`, `proposals`, `done` (or `error`).

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as /api/chat
  participant D as Postgres
  participant O as OpenAI
  B->>R: message
  R->>D: begin_turn (caps, budget, mode, reserve usage row)
  R->>D: load approved memories (RLS)
  par
    R->>O: embed message
    R->>D: match_memories (related notes)
  and
    R->>O: critic step: suggestions, pushback, injection check
  and
    R->>D: last 12 messages
  end
  R->>O: reply (streamed)
  O-->>R: tokens
  R-->>B: delta events (after the flattery guard)
  R->>D: save messages, proposed memories
  R-->>B: proposals, done
  R->>D: tokens, cost, flags on the usage row
```

1. **Sign-in check.** No user, no turn (401).
2. **Input limits.** Body size is checked before parsing. Messages over 4,000 characters are refused (413). Control characters and hidden text-direction characters are removed.
3. **Caps.** `begin_turn` runs in Postgres with the secret key as one locked step: per-minute limit, daily message cap, today's total spend. It writes a usage row that already holds an estimated $0.005, so turns still running count against the budget, and returns a mode: `full`, `lean` (from 80% of the daily budget) or `offline` (budget spent). A blocked turn gets 429 with a plain reason.
4. **Conversation.** Reuses the conversation if the founder's own client can see it (RLS decides), otherwise the server creates one for this founder.
5. **Context, in parallel.** Approved memories through the founder's own client. Related notes: the message is embedded and `match_memories` returns up to 5 approved items with similarity above 0.25 (skipped when offline). The last 12 messages. The critic step (`full` mode only).
6. **Prompt.** System rules (candour, style, safety), then one system message with the memory and the critic's notes as escaped JSON inside `<memory>` and `<notes>` tags, then history, then the founder's message. Memories that look like instructions are left out.
7. **Reply.** Streams from the model, at most 900 tokens (400 in lean mode), through the flattery guard. Offline mode sends a fixed message with the founder's open commitments instead.
8. **Save.** The server writes both messages and the memory suggestions (status `proposed`) with this founder's id, then replaces the estimate on the usage row with real tokens, cost and flags (`flattery_stripped`, `injection_suspected`, `analyze_failed`, `error`). If the browser closes mid-reply, the turn is still saved and billed; if the model reports no token counts, they are estimated from text length.

The critic step does two jobs in one small call: it proposes what to remember and lists claims that need pushback. Its pushback reaches the coach before the reply starts, so the reply can still stream.

## Memory lifecycle

All memory lives in one `memories` table with a `kind`:

| kind | extra fields | used how |
| --- | --- | --- |
| profile, venture | | always in the prompt |
| commitment (a promise) | `state` open/done/dropped, `due_date`, `closed_at` | open ones always in the prompt, overdue ones marked |
| assumption (a guess) | `state` unverified/testing/verified/disproved, `test_plan` (proved wrong if), `due_date` (verdict date), `closed_at` | not-tested ones and running tests (with plan and verdict date) always in the prompt |
| note | | only when similarity search finds it relevant |

One table with typed columns is simpler than five tables and keeps one RLS policy, one export path and one delete path.

| Step | What happens | Code |
| --- | --- | --- |
| Propose | The critic sees only approved memories and suggests up to 4 items, only from what the founder says about themselves. Suggestions that look like instructions or repeat an approved or pending item are dropped. Saved with status `proposed`. | `analyze.ts`, `api/chat` |
| Consent | Each suggestion shows one-tap actions, in chat or on the memory page: a guess can start a test (Kocha's suggested plan, editable, and a verdict date) or be kept as a guess; a promise can be kept or changed first; anything can be rejected. Every action that keeps something is an approval. Reject deletes the row. Pending items left alone are deleted after 7 days. | `HeardItem.tsx`, `api/memories/[id]`, `purge_expired` |
| Store | Approval sets status `active` and stores an embedding (1,536 numbers) for similarity search. Embedding calls are capped per founder at 20 a minute and 200 a day, and stop once the global daily budget is spent (`begin_embed`). Over a cap the memory is still saved, without an embedding: it stays in the prompt if it is a profile, venture, commitment or assumption, but similarity search will not find it. | `api/memories/[id]` |
| Retrieve | Each turn loads up to 200 memories, newest first, and keeps the active profile, venture, open commitments and unverified assumptions, plus related active items by similarity. Proposed items never enter any prompt, the critic step included. | `context.ts`, `prompt.ts` |
| Edit | Text, status, due date and test plan. Changed text of an active item is embedded again. A status change on an active item also writes a `state` event. | `memory-api.ts`, `api/memories/[id]` |
| Track | Evidence lines on a guess and review answers on a promise go to `memory_events`. A review answer is applied in the same request: kept closes the promise; partly or missed records the reason, then either moves the date or drops it. The database sets `closed_at` whenever the state closes and clears it when it reopens. | `api/memories/[id]/events`, `ledger.ts`, migration `20261206090000_ledger.sql` |
| Export | One JSON file: account, settings (retention, review day), memories (pending ones included) each with its events, conversations with messages, usage. | `api/export` |
| Delete | One item, all memories, or the whole account. Every table cascades from the auth user, so account deletion removes everything except usage rows, which keep only token counts and cost with the user link set to empty. | `api/memories`, `api/account` |
| Retention | 7, 30, 90 or 365 days, or keep. Memories expire counted from their last update (new evidence counts as an update), events and messages from when they were written, and a conversation goes once it has no messages left. Saving a setting applies all three at once; an hourly `pg_cron` job runs `purge_expired()` for everyone. | `api/settings`, migrations |

## The ledger

Promises and guesses are memories; what happens to them is a list of events. Three screens use them:

- **Talk.** Each reply ends with "Kocha heard", one row per suggestion with its actions. Below the thread, a check-in for each open promise due today or late. On desktop a rail shows open promises with ticks, running tests with counts for and against, the 14-day record and the review button.
- **Ledger** (`/ledger`). All promises, the record, and guesses by state with one open in detail: status switcher, how-sure meter, the test, the evidence log.
- **Weekly review** (`/weekly`). The promises and running tests whose date has come, fixed when the page opens, one card each, then a summary.

The kept and missed record counts a promise closed as done on the day it closed; a review answered partly or missed on the day it was answered; and an open promise past its due date on that date. Moving a late promise is answered as missed, so a miss is never lost by moving the date. The how-sure meter is 2 plus supporting minus opposing evidence, kept between 1 and 4; a verdict sets it to 5 (confirmed) or 0 (proved wrong).

## Data model

All tables are in `public`. All have Row Level Security, and every policy limits rows to `user_id = auth.uid()`. Signed-in founders can read and delete their own rows, and change their own retention setting. They cannot insert or update conversations, messages, memories, memory events, votes or usage directly: those writes go through the API routes, which clean the input, check ownership with the founder's own client, then write with the secret key and an explicit `user_id`.

| Table | Holds | Notes |
| --- | --- | --- |
| `profiles` | retention setting, review day (0 is Sunday) | one row per founder |
| `conversations` | conversation ids | |
| `messages` | user and assistant messages, up to 8,000 characters | a message can only join a conversation owned by the same founder (composite foreign key `(conversation_id, user_id)`) |
| `memories` | kind, content (up to 500 characters), status, state, due date, test plan, closed at, embedding | database checks keep state, due date and test plan valid for each kind; a trigger keeps `closed_at` in step with state |
| `memory_events` | evidence (stance and note), state changes (from, to), review answers (verdict, reason) | founders can read and delete their own rows, never write them; a composite foreign key `(memory_id, user_id)` means an event can only point at the same founder's memory, and it is deleted with that memory |
| `usage_events` | per request: kind, model, tokens, cost, mode, flags | founders can read their own rows, never write them |
| `review_votes` | votes from the blind review | one vote per reviewer per case |

Database functions:

- `match_memories` runs as the caller, so RLS applies on top of its own `auth.uid()` filter.
- `begin_turn`, `begin_embed`, `admin_usage_by_user`, `admin_usage_by_day` and `purge_expired` run with owner rights and can only be called with the secret key.

## Provider interface

```ts
interface Provider {
  name: 'openai' | 'fake'
  chatModel: string
  streamChat(messages, { maxTokens }): AsyncGenerator<string, Usage>
  json(messages, { maxTokens, model? }): Promise<{ data: unknown; usage: Usage }>
  embed(text): Promise<{ vector: number[]; usage: Usage }>
}
```

- `openai.ts`: the official SDK. Chat model, embedding model and reasoning effort come from env. 60-second timeout, one retry.
- `fake.ts`: deterministic rules and hashed word embeddings. A stand-in, not a model. Used when there is no key, in all browser tests, and for offline evals.

`getProvider()` picks OpenAI when `OPENAI_API_KEY` is set and `fake` otherwise; `LLM_PROVIDER` overrides it. Every call returns token counts and `pricing.ts` turns them into dollars. Unknown models are priced high on purpose so the caps err on the safe side.

## Keys and clients

| Client | Key | Runs in | Used for |
| --- | --- | --- | --- |
| browser | publishable | browser | sign-in only |
| user client | publishable + session cookie | server | every read of founder data, deletes, retention setting |
| admin client | secret | server only (`import 'server-only'`) | writes of founder content after checks, caps, usage, admin metrics, account deletion |

## Why Next.js route handlers, not Supabase Edge Functions

- One codebase and one deploy. The coach logic, guards, evals and tests share the same TypeScript modules.
- Streaming works out of the box on Vercel.
- The evals and unit tests import the exact code the route runs. With Edge Functions (Deno) that code would live in a second runtime.

Edge Functions would make sense for work that must sit next to the database, like webhooks. Nothing here needs that.
