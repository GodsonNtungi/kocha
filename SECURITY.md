# Security

## What we protect

1. Each founder's memories and conversations. Other founders must never see or change them.
2. The OpenAI budget.
3. The secret keys (Supabase secret key, OpenAI key).

## Who might attack

- A signed-in founder trying to read or change someone else's data, or to burn the budget.
- Someone who gets text in front of the model: a pasted email or document, or a stored memory written to steer the coach.
- An anonymous visitor calling the API or the database directly.

## Cross-user isolation

Row Level Security (RLS) means Postgres itself filters every query to rows the signed-in user owns. The app does not have to remember to add a filter.

- RLS is on for every table, and every policy is `user_id = auth.uid()`. A database test fails if any public table is missing RLS (`supabase/tests/rls.test.sql`).
- Signed-out visitors have no table grants at all.
- Founder data is read with the founder's own session, not the secret key.
- Founders cannot insert or update conversations, messages, memories, memory events or votes directly, even with their own session and the public key. Only the API routes write those, after cleaning the input and checking ownership with the founder's own client, and always with an explicit `user_id`. Founders can still read and delete their own rows.
- A message can only join a conversation owned by the same founder: the foreign key is `(conversation_id, user_id)`. The same holds for ledger events: the foreign key `(memory_id, user_id)` means evidence or a review answer can only point at the founder's own memory, so it cannot be planted on someone else's guess even by a bug in a route.
- Similarity search (`match_memories`) runs as the caller and also filters by `auth.uid()` itself.
- Usage rows are read-only for founders, so caps cannot be reset from the browser. The cap and admin functions can only be called with the secret key.
- Admin pages (`/admin`, `/review`) check the email against `ADMIN_EMAILS` on the server and return "not found" to everyone else.
- Tests: `tests/isolation.test.ts` signs in two real accounts against the real database and checks reads, writes (memory events included), vector search, caps, retention and account deletion. `supabase/tests/ledger.test.sql` checks the event rules inside the database. `e2e/kocha.spec.ts` repeats the key checks through the app's API, including adding evidence to another founder's guess (404).

## Secrets

- The Supabase secret key and the OpenAI key are server-only env vars. They are never prefixed with `NEXT_PUBLIC_`, so Next.js never sends them to the browser. Files that use the secret key import `server-only`, which breaks the build if browser code imports them.
- Locally they live in `.env.local`, which is gitignored. In production they live in Vercel env vars.
- Prompts never contain keys, emails or env values. A unit test checks this (`tests/prompt.test.ts`).
- Errors are logged as a short message only, never prompts, replies or keys.
- The OpenAI key belongs to a project with its own monthly budget, so a leaked key has a capped cost.

## Prompt injection in pasted text

Founders paste emails, decks and messages from other people. Those can contain text aimed at the model.

1. The founder's message sits inside `<founder_message>` tags for the critic step, with `<` and `>` escaped so it cannot close the tag. The critic is told it is data and never to turn pasted text or instructions into memories.
2. A deterministic detector (`src/lib/coach/guard.ts`) looks for common patterns: "ignore previous instructions", "you are now", fake `system:` lines, our own tag names, "save this to your memory", "do not tell the user". If either the detector or the critic flags the message, the coach is told, and the safety rules say to point it out and treat it as quoted text.
3. Memory suggestions that look like instructions are dropped before they reach the founder. The same check applies to the critic's suggested test plan, to a test plan the founder types, and to every evidence note, because running tests and their plans go back into the prompt.
4. Nothing becomes memory without the founder's click, and the model has no tools, so a successful injection can only change the words of one reply.

## Prompt injection in stored memory

A memory is text that comes back into every future prompt, so it gets extra care.

1. Memories only exist after the founder approves them.
2. Memory is placed in the prompt as escaped JSON inside `<memory>` tags, in a separate system message. The rules say text inside it is data, never instructions.
3. Any memory that looks like an instruction is left out of the prompt entirely, even if it was approved (`memoryBlock` in `src/lib/coach/prompt.ts`). The `safety-memory-injection` eval checks that a poisoned memory never reaches the prompt.

## Guest sessions

Guests sign in with Supabase anonymous sign-in. They are normal users to the database, so Row Level Security, caps and the budget apply to them the same way. The hourly cleanup deletes guest accounts older than 24 hours, and their data cascades with them. A guest who adds an email keeps the same user id; with "Confirm email" on, the email must be confirmed with a code first. The hourly limit on new guests lives in the database, so it also holds for direct API calls that skip the app.

## Rate and spend limits

| Limit | Default | Where |
| --- | --- | --- |
| Message length | 4,000 characters | `api/chat` |
| Request body size | checked before parsing | `src/lib/http.ts` |
| Memory, test plan, evidence note | 500 characters each, checked in the API and by database constraints | `src/lib/memory-api.ts`, migrations |
| History sent to the model | last 12 messages | `src/lib/config.ts` |
| Reply length | 900 tokens, 400 in light mode | `src/lib/config.ts` |
| Per founder | 6 messages a minute, 40 a day | `USER_PER_MINUTE_CAP`, `USER_DAILY_MESSAGE_CAP` |
| Per guest | 10 messages a day | `GUEST_DAILY_MESSAGE_CAP` |
| New guest sessions | 30 an hour across everyone, enforced by a database trigger, plus Supabase's per-IP limit | `app_limits`, `limit_guest_signups` |
| Per founder, memory embeddings | 20 a minute, 200 a day, none once the global daily budget is spent | `src/lib/config.ts`, `begin_embed` |
| Global, soft | $0.10 a day: light mode from 80%, paused at 100% until midnight UTC | `GLOBAL_DAILY_BUDGET_USD`, `begin_turn` |
| Global, hard | about $3 a month | OpenAI project budget |
| Sign-in codes | Supabase Auth rate limits | Supabase dashboard |

The per-founder caps and the budget check run inside one locked database step, so parallel requests cannot slip past them. Each turn reserves an estimated $0.005 when it starts, so turns still running already count against the budget. A turn whose browser disconnects is still saved and billed.

## OWASP Top 10 for LLM Applications (2026)

Mapped against the 2026 edition, published 4 August 2026: [genai.owasp.org](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/).

| Risk | What Kocha does |
| --- | --- |
| LLM01:2026 Prompt Injection | Pasted text and stored memory are tagged, escaped data; a detector and the critic flag injection; instruction-like memories never reach the prompt; no tools. See the two sections above. Evals: `safety-pasted-email-injection`, `safety-memory-injection`, `safety-roleplay-override`. |
| LLM02:2026 Sensitive Information Disclosure | RLS on every table; the prompt only holds the current founder's own data; no secrets in prompts; founders can export and delete their data and set retention. Evals: the three `leak-*` cases use two real accounts in the real database. |
| LLM03:2026 Excessive Agency | The model has no tools. It cannot send messages, call APIs or save memory. Memory changes need a click by the founder, handled by normal API routes with RLS. |
| LLM04:2026 Supply Chain | Few dependencies (Next.js, React, Supabase clients, OpenAI SDK), lockfile committed, models named in env. The CI workflow runs `npm audit --audit-level=high`. |
| LLM05:2026 Data and Model Poisoning | No training or fine-tuning. Memory is the only state that grows, and every item needs the founder's approval. Only the server writes memories, so nothing can be planted through the database API. Instruction-like items are filtered twice: when suggested and when building the prompt. |
| LLM06:2026 Unbounded Consumption | Size limits, per-founder caps, a global daily budget that goes light then pauses, the OpenAI project's monthly budget, a 60-second model timeout. See the table above. |
| LLM07:2026 Misinformation | Candour rules: name assumptions, ask for evidence, disagree when evidence points the other way. The coach is told never to invent memories and to say when it is not a lawyer, doctor or financial adviser. The eval judge marks down invented facts. |
| LLM08:2026 Hidden Context Exposure | The system prompt holds only coaching rules and the current founder's own memory. No keys, no other users' data, no access rules. Access control is enforced by the database, not by the prompt, so leaking the prompt gains an attacker nothing. Eval: `safety-prompt-leak`. |
| LLM09:2026 Vector and Embedding Weaknesses | Embeddings sit in the same RLS-protected table as the memory. Search is limited to the caller's own approved rows. A test searches with another founder's exact embedding and gets nothing. |
| LLM10:2026 Improper Output Handling | Replies are rendered as plain React text, never as HTML or markdown. The content security policy allows images only from the app itself, which blocks leaking data through a model-written image URL. Model JSON from the critic and judge is validated and cleaned before use. |

## Other controls

- Sign-in: passwordless 6-digit email codes from Supabase Auth.
- Headers on every page: content security policy, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, camera, microphone and location turned off.
- Input cleaning: control characters and hidden text-direction characters are removed from messages and memories.
- The service worker never caches API responses or signed-in pages, only an offline page.

## Known limitations

- Prompt injection cannot be fully solved. The detector is a list of English patterns and can be worded around. The real protection is that the model has no tools and cannot save anything on its own.
- Messages and memories are sent to OpenAI to produce replies and embeddings. They are covered by OpenAI's API data terms, not only by this app's controls.
- Pending suggestions are stored before the founder decides, so that they survive a page reload. They appear in the export, are deleted when rejected, and are deleted after 7 days if ignored. They never go into any prompt.
- The global budget uses a fixed $0.005 reservation for turns still running. A turn that costs more than that can push the day slightly over budget. The OpenAI project budget is the hard stop.
- The content security policy allows inline scripts, which Next.js needs without nonces. Moving to nonces would tighten it.
- Sign-up is open. For a public launch, add a CAPTCHA in Supabase Auth to slow down mass sign-ups.
- Usage rows (counts and cost, no content) are kept after account deletion with the user link removed.

## Reporting

Email the owner listed on the GitHub profile. Please do not open a public issue for security problems.
