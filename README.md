# Kocha

Kocha (Kiswahili for coach) is an AI coach for early-stage founders. It remembers who you are, what you are building, what you promised to do and what you still have not tested. It asks questions and pushes back instead of cheering you on. It only remembers what you approve.

Built with TypeScript, Next.js (App Router), Supabase (Auth, Postgres, pgvector, Row Level Security) and OpenAI. Installable as a Progressive Web App.

| Coach | What Kocha remembers |
| --- | --- |
| ![Chat on desktop](docs/screenshots/chat-desktop.png) | ![Memory page](docs/screenshots/memory-desktop.png) |

| Phone | Admin: usage and cost | Blind A/B review |
| --- | --- | --- |
| ![Chat on a phone](docs/screenshots/chat-phone.png) | ![Admin page](docs/screenshots/admin-desktop.png) | ![Review page](docs/screenshots/review-desktop.png) |

## What it does

- **Coach chat with streaming replies.** Candid by design: a candour rubric in the prompt, a critic step that reads each message first, and a guard that strips flattering openers from the stream.
- **Memory across sessions.** Structured memory (about you, your venture, commitments with due dates and status, assumptions not yet tested) plus vector search over approved notes with pgvector.
- **Consent first.** Kocha proposes what to remember. You approve, edit or reject each item. Nothing is used until you approve it.
- **You control your data.** The "What Kocha remembers" page lets you edit, change status, export everything as JSON, delete one item or all of them, set auto-delete after 7, 30, 90 or 365 days, and delete your account for real.
- **Strict isolation.** Row Level Security on every table, every query runs as the signed-in user, the service key never reaches the browser. Tests prove one founder cannot read or change another founder's data.
- **LLM security.** Defences against prompt injection in pasted text and in stored memory, safe output (plain text only, strict content security policy), input size limits, rate limits. See [SECURITY.md](SECURITY.md).
- **Cost control.** Tokens and estimated cost logged per request and per user, a per-user daily message cap, a per-minute limit, and a global daily budget that first goes light and then pauses. An `/admin` page shows it all to allowlisted admins.
- **Evals.** 21 cases with rubrics, an LLM judge, a blind A/B review page and a regression command that fails if a change makes things worse. See [EVALS.md](EVALS.md).

How it fits together: [ARCHITECTURE.md](ARCHITECTURE.md).

## Run it locally

You need Node 22 or newer and Docker.

1. `npm ci`
2. `npx supabase start` (the first run downloads images, a few minutes)
3. `npm run env:local` writes `.env.local` with the local Supabase keys
4. Optional: put your OpenAI key in `.env.local` as `OPENAI_API_KEY=...`. Without a key, a rule-based offline coach replies, so you can still try every feature.
5. `npm run dev` and open http://localhost:3000
6. Sign in with any email. Read the 6-digit code at http://127.0.0.1:54324 (the local mail catcher).

`admin@kocha.test` is the local admin. Change `ADMIN_EMAILS` in `.env.local` to use your own.

## Checks

| Command | What it does |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests and real-database isolation tests (Vitest, needs `npx supabase start`) |
| `npm run test:db` | Database tests: RLS on every table, no grants to signed-out users |
| `npm run test:e2e` | Browser tests (Playwright): sign-in by email code, chat, consent, export, delete, isolation, limits, admin |
| `npm run eval` | Run the eval set. Uses OpenAI if a key is set, otherwise the offline coach |
| `npm run eval:regress` | Run evals and fail if any category is worse than the saved baseline |
| `npm run eval:baseline` | Run evals and save the result as the new baseline |
| `npm run build` | Production build |

End-to-end tests always use the offline coach, so they are free and give the same result every time. The first `npm run test:e2e` needs `npx playwright install chromium`.

## Deploy to Vercel and Supabase

About 45 minutes. Do these in order.

### 1. OpenAI key with a spending cap

1. At platform.openai.com, create a new project called `kocha`.
2. In the project's limits, set a monthly budget of $3. OpenAI stops requests at that limit. This is the hard cap.
3. Optional but good: in the project's model limits, allow only `gpt-5.4-mini` and `text-embedding-3-small`.
4. Create an API key inside that project. Copy it once. Never put it in code or in a `NEXT_PUBLIC_` variable.

The app adds its own softer cap on top: `GLOBAL_DAILY_BUDGET_USD=0.10`, about $3 a month. At 80% of it Kocha switches to light mode (shorter replies, no memory suggestions). At 100% it pauses live coaching until midnight UTC and says so. Each founder also has `USER_DAILY_MESSAGE_CAP` and `USER_PER_MINUTE_CAP`. One real coach turn costs about $0.003, so $3 is roughly 1,000 turns.

### 2. Supabase project

1. Create a project at supabase.com. Pick a region near your users.
2. From this folder: `npx supabase login`, then `npx supabase link --project-ref <your-project-ref>`, then `npx supabase db push`. This creates the tables, policies, functions and the hourly retention job.
3. In Authentication, URL configuration: set Site URL to your Vercel URL and add it to the redirect URLs.
4. In Authentication, email templates: edit "Magic link" and "Confirm signup" so the body shows the code with `{{ .Token }}`. You can paste `supabase/templates/code.html`.
5. In Authentication, SMTP: add a real email provider for anything beyond a demo. The built-in sender has a very low hourly limit.
6. In Project Settings, API keys: copy the project URL, the publishable key and a secret key.

### 3. Vercel

1. Push this folder to a GitHub repository and import it at vercel.com.
2. Add these environment variables for Production and Preview:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `SUPABASE_SECRET_KEY` | Supabase secret key (server only) |
| `OPENAI_API_KEY` | The key from step 1 |
| `OPENAI_MODEL` | `gpt-5.4-mini` |
| `OPENAI_REASONING_EFFORT` | `low` |
| `GLOBAL_DAILY_BUDGET_USD` | `0.10` |
| `USER_DAILY_MESSAGE_CAP` | `40` |
| `USER_PER_MINUTE_CAP` | `6` |
| `ADMIN_EMAILS` | your email |

3. Deploy. Open the site, sign in with your email, send a message, and check that `/admin` shows the turn and its cost.

## Project layout

```
src/app            pages and API route handlers
src/lib/coach      prompt, critic step, guards, memory loading
src/lib/llm        provider interface, OpenAI and offline providers, pricing
supabase           migration (schema, RLS, functions), database tests, email template
evals              cases, judge, runner, saved results
tests, e2e         Vitest and Playwright tests
```
