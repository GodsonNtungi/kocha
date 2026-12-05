# Kocha

Kocha (Kiswahili for "coach") is an AI coach for early-stage founders. It helps a founder turn guesses into tested facts and promises into kept commitments. It pushes back when you state a guess as a fact, and every pushback ends in something you can do with one tap: turn the guess into a test, keep a promise with a date, or change it. It tracks each test's evidence and each promise's kept or missed record, asks how it went on the due day, and walks you through a short weekly review. It only remembers what you approve, and you can read, edit, export or delete everything it keeps.

Built with TypeScript, Next.js (App Router), Supabase (email sign-in, Postgres, pgvector, Row Level Security) and OpenAI. It installs on a phone as a Progressive Web App (a website that can be added to the home screen like an app).

## Screenshots

| Talk: what Kocha heard | Turn a guess into a test | Ledger: a test and its evidence |
| --- | --- | --- |
| ![Chat with one-tap actions and a check-in](docs/screenshots/chat-desktop.png) | ![Test builder inside the chat](docs/screenshots/chat-test-desktop.png) | ![Ledger with a guess under test](docs/screenshots/ledger-desktop.png) |

| Weekly review | What Kocha remembers | Landing |
| --- | --- | --- |
| ![Weekly review card](docs/screenshots/weekly-desktop.png) | ![Memory page](docs/screenshots/memory-desktop.png) | ![Landing page](docs/screenshots/landing-desktop.png) |

| Phone: talk | Phone: test builder | Phone: ledger | Phone: review |
| --- | --- | --- | --- |
| ![Chat on a phone](docs/screenshots/chat-phone.png) | ![Test builder on a phone](docs/screenshots/chat-test-phone.png) | ![Ledger on a phone](docs/screenshots/ledger-phone.png) | ![Review on a phone](docs/screenshots/weekly-phone.png) |

| Phone: landing | Phone: memory | Admin: usage and cost | Blind A/B review |
| --- | --- | --- | --- |
| ![Landing on a phone](docs/screenshots/landing-phone.png) | ![Memory on a phone](docs/screenshots/memory-phone.png) | ![Admin page](docs/screenshots/admin-desktop.png) | ![Review page](docs/screenshots/review-desktop.png) |

The design references and the two directions considered are in [docs/design](docs/design/DIRECTIONS.md).

## Features

- **Coach chat with streamed replies.** Candid by design: candour rules in the prompt, a critic step that reads each message first and notes claims without evidence, and a guard that removes flattering openers from the reply as it streams.
- **Talk, then act.** Under each reply, "Kocha heard" lists the guesses and promises in your message. A guess can become a test in one tap: Kocha suggests the result that would prove it wrong, you edit it and pick a verdict date. A promise can be kept with its date or changed first. Words Kocha pushes back on are underlined.
- **Ledger.** Promises with one-tap ticks and a 14-day kept and missed record. Guesses move through Not tested, Testing, Confirmed and Proved wrong; each has its test, an evidence log ("supports it" or "goes against it") and a meter of how sure you can be.
- **Check-ins and weekly review.** On or after a promise's due day Kocha asks how it went: kept, move the date (a late move counts as a miss) or ask later. On the review day you pick (Sunday by default), the review page closes every promise and test that reached its date, one card at a time.
- **Memory across sessions.** Structured memory (about you, your venture, promises, guesses and running tests) plus similarity search over approved notes with pgvector.
- **Consent first.** After a message, Kocha suggests up to four things to remember. Nothing is kept until you tap an action. Suggestions wait as "pending", are never given to the coach until you approve them, and are deleted after 7 days if you do nothing.
- **You control your data.** The "What Kocha remembers" page lets you edit items, change their status, export everything as JSON (evidence and review answers included), delete one item or all of them, auto-delete after 7, 30, 90 or 365 days, pick your review day, and delete your account.
- **Guest mode.** "Try as a guest" starts a session without an email (Supabase anonymous sign-in). Guests get the same isolation, a lower daily cap (10 messages), and a banner saying their data is deleted after 24 hours. Adding an email keeps the same account and all its memory.
- **Strict isolation.** Row Level Security on every table: the database itself only returns rows that belong to the signed-in founder. The secret key never reaches the browser. Tests prove one founder cannot read or change another founder's data.
- **LLM security.** Defences against prompt injection in pasted text and in stored memory, plain-text output with a strict content security policy, input size limits and rate limits. See [SECURITY.md](SECURITY.md).
- **Cost control.** Tokens and estimated cost are logged per request and per founder. Each founder has a daily message cap and a per-minute limit. A global daily budget first makes Kocha lighter, then pauses live coaching. An `/admin` page shows all of it to allowlisted admins.
- **Evals.** 21 test conversations with rubrics, an LLM judge, a blind A/B review page and a regression command that fails when a change makes things worse. See [EVALS.md](EVALS.md).

How it fits together: [ARCHITECTURE.md](ARCHITECTURE.md).

## Quick start (local)

You need Node 22 or newer and Docker.

1. `npm ci`
2. `npx supabase start` starts Postgres, auth and a mail catcher in Docker. The first run downloads images and takes a few minutes. It also applies the migrations in `supabase/migrations/`.
3. `npm run env:local` writes `.env.local` with the local Supabase URL and keys. It keeps any values you already set there.
4. Optional: add `OPENAI_API_KEY=...` to `.env.local`. Without a key, a rule-based offline coach replies, so every feature still works at no cost.
5. `npm run dev` and open http://localhost:3000
6. Sign in with any email. Read the code in the local mail catcher at http://127.0.0.1:54324

`admin@kocha.test` is the local admin. Change `ADMIN_EMAILS` in `.env.local` to use your own email.

All settings are listed with comments in [.env.example](.env.example).

## Tests and evals

| Command | What it does |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests and real-database isolation tests (Vitest). Needs `npx supabase start`. |
| `npm run test:db` | Database tests (pgTAP): RLS on every table, no access for signed-out visitors, no direct access to the cap and admin functions, ledger rules (events written only by the server, never across users, purged with retention) |
| `npm run test:e2e` | Browser tests (Playwright): sign-in by email code, chat, consent, turning a guess into a test, evidence, promise ticks and check-ins, weekly review, review day, export, delete, isolation, limits, admin, install |
| `npm run eval` | Run the eval set. Uses OpenAI if a key is set, otherwise the offline coach |
| `npm run eval:regress` | Run evals and fail if any group is worse than the saved baseline |
| `npm run eval:baseline` | Run evals and save the result as the new baseline |
| `npm run build` | Production build |

Browser tests always use the offline coach, so they are free and give the same result every time. The first `npm run test:e2e` needs `npx playwright install chromium`.

GitHub Actions (`.github/workflows/ci.yml`) runs `npm audit --audit-level=high`, lint, typecheck, then starts Supabase and runs the database tests, Vitest and the eval regression gate, all with the offline coach.

## Deploy to Vercel and Supabase

Do these in order. Plan for about 45 minutes.

### 1. OpenAI project with a spending cap

1. At platform.openai.com, create a new project called `kocha`.
2. In the project's limits, set a monthly budget of $3. This is the hard cap.
3. Optional: in the project's model limits, allow only `gpt-5.4-mini` and `text-embedding-3-small`.
4. Create an API key inside that project. Never put it in code or in a variable that starts with `NEXT_PUBLIC_`.

### 2. Supabase project

1. Create a project at supabase.com. Pick a region near your users, and set the matching Vercel function region in `vercel.json` (`dub1` pairs with eu-west-1). Every page makes several database calls, so the two must be close.
2. From this folder run `npx supabase login`, then `npx supabase link --project-ref <your-project-ref>`, then `npx supabase db push`. This creates the tables, policies, functions, and the hourly job (pg_cron) that deletes data past each founder's chosen retention.
3. Authentication, URL configuration: set Site URL to your Vercel URL, for example `https://kocha.vercel.app`, and add it to Redirect URLs. If you use Vercel preview deployments, also add `https://*-<your-vercel-team>.vercel.app/**`.
4. Authentication, email templates: paste `supabase/templates/code.html` into "Magic link" and "Confirm signup", and `supabase/templates/email-change.html` into "Change email address". The sign-in email holds a code (6 to 10 digits, set by "Email OTP length") and a link to `/auth/callback?token_hash=...`, which works in any browser. Default Supabase links (`?code=`) also work, but only in the browser that asked for them.
5. Authentication, sign-in providers: turn on "Allow anonymous sign-ins" for guest mode, and keep "Confirm email" on so a guest has to prove an email before it is added. New guest sessions are capped at 30 an hour in the database; change the `guest_signups_per_hour` row in `app_limits` to tune it.
6. Authentication, SMTP: add a real email provider for anything beyond a demo. The built-in sender allows only a few emails an hour.
7. Project Settings, API keys: copy the project URL, the publishable key and a secret key.

### 3. Vercel

1. Push this folder to a GitHub repository and import it at vercel.com.
2. Add these environment variables for Production (and Preview if you use it):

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
| `GUEST_DAILY_MESSAGE_CAP` | `10` |
| `ADMIN_EMAILS` | your email |

3. Deploy. Open the site, sign in, send a message, and check that `/admin` shows the turn and its cost.

## Cost

Two caps work together:

1. **Hard cap at OpenAI.** The OpenAI project is capped at about $3 a month. Past that, OpenAI refuses requests.
2. **Soft cap in the app.** `GLOBAL_DAILY_BUDGET_USD=0.10` is about $3 a month. Before each turn the app adds up today's estimated spend (UTC day):
   - below 80%: normal replies;
   - from 80%: light mode, with shorter replies and no memory suggestions;
   - at 100%: live coaching pauses until midnight UTC. Kocha says so and lists your open commitments, and the memory page still works.

Each founder also has `USER_DAILY_MESSAGE_CAP` (default 40 a day) and `USER_PER_MINUTE_CAP` (default 6 a minute). Real per-turn cost shows on `/admin`. Supabase and Vercel free tiers cover a demo of this size.

## Project layout

```
src/app            pages (talk, ledger, weekly review, memory, admin) and API route handlers
src/components     chat actions, ledger rail, guess detail, shared pieces
src/lib/ledger.ts  kept and missed record, confidence, review queue, date rules
src/lib/coach      prompt, critic step, guards, memory loading
src/lib/llm        provider interface, OpenAI and offline providers, pricing
supabase           migrations (schema, RLS, functions), database tests, email templates
evals              cases, judge, runner, saved results
tests, e2e         Vitest and Playwright tests
docs/screenshots   screenshots used above
```
