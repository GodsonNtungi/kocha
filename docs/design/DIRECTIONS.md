# Kocha redesign: two directions

The job of the UI: help a founder turn guesses into tested facts and promises into kept commitments.
Today the app tracks both, but only as text with a status dropdown. Nothing moves, nothing is measured,
and the founder has to leave the chat to act on what Kocha pushed back on.

## What is weak today

Screenshots of the live app (guest mode, 5 Dec 2026) are in `current/`.

1. **Pushback ends in a paragraph.** Kocha's replies are good, but the only actions are three
   identical "Remember / Edit / Don't keep" rows (9 buttons for one reply, `current/chat-reply-desktop.png`).
   Nothing says "turn this into a test" or "set a date".
2. **Guesses have no life cycle.** An assumption is a line of text plus a tiny `<select>` with three states
   (`current/memory-desktop.png`). No test plan, no evidence, no sense of how sure the founder can be.
3. **Promises have no history.** No kept or missed record, no week view, no reminder on the due day.
   "Overdue" is a small grey label in the sidebar.
4. **The Memory page is a settings page.** Tracking, editing, retention and "Delete my account" share one
   long list. Empty kinds still show a heading, a "0" and "Nothing yet."
5. **Phone hides the table.** The commitments and guesses collapse into a `<details>` line with a small
   arrow (`current/chat-phone.png`); the guest banner takes two rows above it.
6. **Numbers read oddly.** Atkinson Hyperlegible draws a slashed zero, so "20,000 TZS" renders as
   "2Ø,ØØØ". Direction B tries Public Sans to compare.

References and what each one gave: `refs/refs.md`.

---

## Direction A: The Evidence Board

Files: `direction-a.html`, `direction-a-desktop.png`, `direction-a-phone.png`

- A "This week" home: three plain numbers (guesses tested, promises kept, next thing due) above a board.
- Guesses live on a 4-column board: Not tested, Testing, Confirmed, Proved wrong. Clicking a card opens
  a detail panel with a status stepper, a 5-step "how sure you can be" meter, the test and its verdict
  date, and an evidence log where each line is marked "supports" or "goes against".
- Promises show as a Mon to Sun strip (kept, missed, open) plus a 6-week kept/missed record.
- Chat becomes a docked input at the bottom and a "Talk" tab. Phone: board columns become a filter row,
  the detail panel stacks below, bottom tab bar.
- Look: serif headings (Newsreader) for a ledger feel, Atkinson body, colour only for state.

The mockup is clickable: select a card, move it with the stepper, log evidence and watch the meter move.

## Direction B: Talk, then act

Files: `direction-b.html`, `direction-b-desktop.png`, `direction-b-phone.png`

- Chat stays the centre. Kocha underlines the exact words it is pushing back on.
- Under each reply, "Kocha heard 2 things" lists each guess and promise with one-tap actions:
  guess: Turn into a test / I have proof / Not now; promise: Keep the date / Make it smaller / Change the date.
- "Turn into a test" opens an inline builder: "What result would prove this wrong?" (prefilled by Kocha,
  editable) and verdict-date choices. One tap starts it.
- On the due day Kocha opens with a check-in: "You said you would call 10 barbers today. How did it go?"
  with Done / Partly / Move it.
- A right rail (phone: a "This week" bar that opens the Ledger tab) shows promises as checkboxes,
  running tests with a for/against bar, a 14-day kept/missed strip, and the Sunday review button.
- Sunday review: one item per card, Kept / Partly / Missed, a reason chip, a short Kocha note,
  then "Try again Sat" or "Drop it". About 4 minutes, typing optional.
- Look: Public Sans throughout, same green, no serif.

The mockup is clickable: the test builder's date chips and "Start the test" work.

---

## Data both directions need

One migration, shared by both. No new services.

| Change | Why |
|--------|-----|
| `memories.state` for assumptions gains `testing` (check constraint update) | The middle column / "test running" state |
| Relax `check (due_date is null or kind = 'commitment')` to allow assumptions | Reuse `due_date` as the verdict date |
| `memories.test_plan text` (max 500), null unless an assumption is being tested | "What would prove this wrong" |
| `memories.closed_at timestamptz` | When a promise was kept or dropped, for the kept/missed record |
| New table `memory_events`: `id, memory_id (fk, cascade), user_id, type ('evidence','state','review'), stance ('for','against' or null), note text <= 500, from_state, to_state, reason, created_at` with the same row-level security as `memories` | Evidence log, state history, review answers, kept/missed history. One table covers all of it |
| Include `memory_events` in `/api/export`, the retention purge and the guest purge | Keeps the privacy promises true |
| Commitments: add state `missed`, or derive it from `due_date < today and state = 'open'` (derive is simpler; recommended) | The kept/missed record |

Direction B also needs:
- the reply analysis (`src/lib/coach/analyze.ts`) to return a suggested "proved wrong if" line with each
  guess, so the builder can prefill it (one extra field in the existing proposal JSON);
- a due-day check-in: when the founder opens Talk, the server adds a Kocha message for each open
  promise due today or overdue. No scheduled job needed.

## Components

| Component | A | B |
|-----------|---|---|
| Snapshot numbers (`WeekSnapshot`) | yes | in the rail |
| `GuessBoard` + `GuessDetail` (stepper, meter, test, evidence log) | yes | `GuessDetail` reused on the Ledger tab |
| `PromiseWeek` strip + `PromiseRecord` | yes | `PromiseList` + 14-day strip |
| `HeardItems` (replaces `ProposalCard` in chat) + `TestBuilder` | docked chat only | yes, core |
| `CheckIn` message | no | yes |
| `SundayReview` flow (one card per item) | button only | yes |
| Memory page | trimmed to "About you / venture" + privacy settings | same |
| API: `POST /api/memories/[id]/events`, extend `PATCH /api/memories/[id]` for `test_plan`, `testing` | yes | yes |

## Effort

| Work | A | B |
|------|---|---|
| Migration, RLS, export and purge updates, database tests | 6 h | 6 h |
| Events API + memory API changes + unit tests | 5 h | 5 h |
| New pages and components | 22 h (week home, board, detail, promises, docked chat) | 16 h (heard items, test builder, check-in, rail, ledger tab) |
| Sunday review flow | 3 h (entry point only) | 7 h |
| Coach changes (analysis field, check-in) | 1 h | 5 h |
| Phone layouts, keyboard and screen reader pass | 6 h | 5 h |
| End-to-end tests, screenshots, eval rerun | 6 h | 6 h |
| **Total** | **about 49 h** | **about 50 h** |

## Recommendation

**Build Direction B, and use Direction A's guess detail panel as B's Ledger tab.**

- The moment Kocha pushes back is the moment the founder is most willing to act. B puts the action
  right there; A asks them to go to another page.
- B keeps the coach's voice at the centre, which is what makes Kocha different from a task tracker.
- A's board and evidence log are the best part of A. In B they become the Ledger tab, reached from the
  rail or the phone's "This week" bar, so the work is not wasted. Add about 6 hours: roughly **56 hours** total.
- Switch the body font to Public Sans (or keep Atkinson only for long text) so money amounts read
  normally. Decide this before building; it touches every screen.

Open question for the owner: should "Sunday" be fixed, or should the founder pick their review day?
