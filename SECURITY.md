# Security

## What we protect

1. Each founder's memories and conversations. Other founders must never see or change them.
2. The OpenAI budget.
3. The secret keys.

## Who might attack

- A signed-in founder trying to read or change someone else's data, or to burn the budget.
- Someone who gets text in front of the model: a pasted email or document, or a stored memory written to steer the coach.
- An anonymous visitor calling the API directly.

## Data isolation

- Row Level Security on every table. Each policy is `user_id = auth.uid()`. A database test checks that no public table is missing RLS (`supabase/tests/rls.test.sql`).
- Signed-out visitors have no table grants at all.
- All founder data is read and written with the founder's own session, not the secret key.
- Messages join conversations through a composite key `(conversation_id, user_id)`, so nobody can attach a message to someone else's conversation.
- Vector search (`match_memories`) runs as the caller and filters by `auth.uid()` as well.
- Usage rows are read-only for users, so caps cannot be reset from the browser. The cap and admin functions can only be called with the secret key.
- Tests: `tests/isolation.test.ts` uses two real accounts against the real database. `e2e/kocha.spec.ts` repeats the key checks through the app's API.

## OWASP Top 10 for LLM Applications (2025)

| Risk | What Kocha does |
| --- | --- |
| LLM01 Prompt injection | System rules say memory and notes are data. Memory goes into the prompt as escaped JSON inside tags, so stored text cannot close a tag. Memories that look like instructions are kept out of the prompt. A detector flags injection in the founder's message and tells the coach to treat it as quoted text. The critic is told never to turn pasted text into memories. Evals cover pasted-email injection, poisoned memory and persona override. |
| LLM02 Sensitive information disclosure | Strict per-user isolation (above). The prompt only ever holds the current founder's approved memories. Export and delete for the founder's own data. No secrets in prompts, checked by a unit test and an eval. |
| LLM03 Supply chain | Few dependencies: Next.js, React, Supabase clients, the OpenAI SDK. Lockfile committed. Model and embedding model pinned by env. |
| LLM04 Data and model poisoning | No training or fine-tuning. Memory is the only learned state, and it needs the founder's approval for every item. |
| LLM05 Improper output handling | Replies are rendered as plain text, never as HTML or markdown. The content security policy allows images only from the app itself, so a model cannot leak data through an image URL. Model JSON is validated and cleaned before use. |
| LLM06 Excessive agency | The model has no tools. It cannot send messages, call APIs or save memory. Saving needs a click by the founder. |
| LLM07 System prompt leakage | The system prompt holds no secrets, keys, emails or other users' data. Leaking it reveals only coaching rules. |
| LLM08 Vector and embedding weaknesses | Embeddings are stored per user under RLS. Search is limited to the caller's own active rows. A test searches with another user's exact embedding and gets nothing. |
| LLM09 Misinformation | The coach is told never to invent memories and to say when it is not a lawyer, doctor or financial adviser. Memory recall is checked in evals. |
| LLM10 Unbounded consumption | 4,000-character message limit, body size limit, 12 messages of history, capped reply tokens, 6 messages per minute and 40 per day per user, a global daily budget that degrades and then pauses, and the OpenAI project's own monthly limit. |

## Other controls

- Auth: passwordless email codes from Supabase Auth, which has its own rate limits.
- Headers: content security policy, `frame-ancestors 'none'`, `nosniff`, strict referrer policy.
- Input cleaning: control and direction-changing Unicode characters are removed.
- Logs: errors log a short message, never prompts, replies or keys.
- The OpenAI key lives only in `.env.local` (gitignored) and in Vercel env vars.

## Known limits

- Prompt injection cannot be fully solved. The defences above lower the risk. The model having no tools keeps the damage small.
- A founder can write rows in their own account through the Supabase API, for example an approved memory. This only affects their own coach.
- The global budget is checked before a turn, so many turns at once can overshoot it slightly. The OpenAI project limit is the hard stop.
- The content security policy allows inline scripts, which Next.js needs without nonces. Moving to nonces would tighten it.
- Signing up is open. For a public launch, add CAPTCHA in Supabase Auth to slow down mass sign-ups.

## Reporting

Email the owner listed on the GitHub profile. Please do not open a public issue for security problems.
