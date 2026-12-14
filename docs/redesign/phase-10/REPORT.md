# Zajel redesign — Phase 10 handoff: Automatic sorting and Ask Zajel

**Owner decision:** Pending until Dillion chooses approve, revise or revert. Sorting (10A) and the assistant (10B) can be reviewed apart.

## Phase and scope

Phase 10, review §§15 and 16. Starting revision `fe1e9ff` (Phase 09). Committed locally on branch `phase-10-sorting-assistant`, stacked on Phase 09. Nothing pushed, merged or deployed.

## Result

**Ready for review, with one action withheld.** Viewing, previewing and applying are now distinct. The preview asks first, says what would be sent and to whom, and can be called off before anything is requested. **Applying a preview is withheld:** the only existing way to put mail in a tab records each move as *your* correction and teaches Jev from it, so applying Jev's own picks through it would corrupt the "moved by you" count and its learning. The report proposes the missing contract. Ask Zajel suggests by context, sends nothing until a suggestion is chosen, and starts afresh when the account changes. No provider was called: the sandbox ran sorting in the app's own mock mode, and tests mock everything.

## Request and write boundaries (as built)

| Action | Request | Writes |
|---|---|---|
| Opening Settings → Inbox tabs | Page load only | None |
| "Preview sorting for N emails" (first press) | **None.** Shows what would be sent | None |
| Cancel | **None** | None |
| Continue | `POST /api/jev/preview`, once | **No mailbox writes** (no `Email/set` in that path). In live mode, the month's token usage is recorded, as before; in mock mode nothing |
| Preview again | Asks first again, then one `POST` | Same as Continue |
| Apply a preview | **Not offered** (see gap 1) | — |
| Sort the mail already in your Inbox (existing) | Unchanged: queues the Inbox for the pipeline, which judges each again | Sets tabs (keywords) as before |
| Opening Ask Zajel | `GET /api/ai/conversations` only (the list of past chats) | None |
| Choosing a suggestion | `POST /api/ai/agent` with that prompt and, for message suggestions, the open message's id | None by itself. Sending, scheduling, mailbox changes and automations stay behind the existing confirmation cards |

## User-visible changes

**10A — Automatic inbox sorting** (Settings → Inbox tabs)
- The section is now **Automatic inbox sorting**, with each account first: its address, then **status** ("On · Tabs shown", "Off", "Off · Tabs shown (pins and your moves only)") and **outcome** ("This month: 41 sorted, 3 moved by you · about $0.05 · last sorted 3h ago", or "Nothing sorted this month · not sorted yet"). "Last sorted" is new, read from the time Jev's last decision was recorded (`decided_at`, which was already stored).
- **Beside the switches:** who sorts and what is sent ("Sorted by Jev, using TypeSafe (an outside service)", the fields, sent once to choose a tab), and the difference between local display and an outside request ("Showing tabs, pins and the mail you move happen on this server. Only sorting asks an outside service."). It also says that the moved-by-you count isn't a measure of accuracy.
- **Usage and model details** (folded): model, rate, and each account's tokens and cost this month, or "No usage this month". "What Jev is sent" stays, folded, with the full list.
- **Preview:** "Try it" is now **"Preview sorting for 54 emails"**: the real batch, the newest Inbox emails up to 200, fewer when the Inbox holds fewer. The first press shows what would happen (live: "This sends your newest N Inbox emails from you@… to TypeSafe, once: …"; mock: "judged on this server. Nothing is sent anywhere.") with **Continue** and **Cancel**. Results show counts, each row's proposed tab, failures as "No answer", and say that Preview again asks about all of them again. A note says nothing was moved and points to the existing "Sort the mail already in your Inbox" for real sorting.
- Pinned senders and category identifiers are untouched.

**10B — Ask Zajel and names**
- **Suggestions by context**, with a line saying which and that nothing is sent until one is chosen:
  - Inbox: Summarize today · Show important updates.
  - Open message: Summarize · Extract actions · Draft a reply ("for me to review. Don't send it") · Translate.
  - Calendar: Prepare for today · Find available time · Summarize tomorrow.
  - Not offered, because the capability doesn't exist: "find messages needing replies" (no reliable signal, as in Phase 09), and **any composer suggestion** (the composer has no assistant to propose an edit with).
- **Switching mail account starts a new conversation**, so nothing asked or answered for one account stays on screen for another (the old chat stays in History). Suggestions follow the open message as it changes.
- **Names:** Settings menu and page "Assistant" → **Ask Zajel**; "Scheduled jobs" → **Automations**; "Semantic search" → **Intelligent search**; "Activity" → **Activity history**; "Let Jev sort new mail" → **Automatic inbox sorting**; usage under **Usage and model details**. Old names stay as settings-search terms ("Assistant", "Semantic search", "Jev", "Let Jev sort new mail"), and every section id and address is unchanged (`#jobs`, `#activity`, `#search`, `#jev-heading`), so links and saved settings still work. Provider and model names remain visible.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Mocked preview makes no mailbox writes | **Pass.** Live: the only non-GET request was one `POST /api/jev/preview`; no mailbox write path exists in that endpoint. Tests assert no other write. | `requestsAfterPreview`; `inbox-tabs/page.test.ts` |
| Cancel | **Pass.** Cancel made no request (live and test). Before this phase a single press sent the preview. | `requestsAfterCancel` (before: one POST; after: none) |
| Correction | **Not offered.** No safe apply contract (gap 1), so corrections would have nowhere to go. | — |
| Partial failure, retry | **Pass.** One failed row shows "No answer" and the summary explains it; a provider error shows its message, and trying again asks first again, then sends once more. | tests |
| Explicit apply without duplicate writes | **Blocked**: apply withheld (gap 1). | — |
| Disabled sorting, no usage data, provider errors | **Pass.** Off/not configured states, "No usage this month", and the error path are tested; live capture shows Off and no usage. | `01`, `02`; tests |
| Opening the assistant sends no mail content | **Pass.** Opening made one request, `GET /api/ai/conversations`; opening it on a message made no agent request. | `requestsOnOpen`, `requestsOnMessageOpen`; `AIAssistantRail.context.test.ts` |
| Switching accounts or messages clears stale suggestions and results | **Pass.** Suggestions change with the route and open message; an answer disappears when the account changes. | `06`–`08`; tests |
| Declining a writing suggestion leaves the draft unchanged | **Not applicable:** there are no composer suggestions to decline (none exist to build on). | — |
| No real provider calls in tests | **Pass.** All tests stub `fetch`; the sandbox ran `JEV_MOCK=1`. | — |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,441 of 2,450 pass; the 9 failures are the known Node 26 storage issue |
| `npm test` with `--no-experimental-webstorage` | **2,450 of 2,450 pass** |
| `npm run build` | Pass |
| New tests | `sorting/summary.test.ts` (4), 4 preview tests and 2 rewritten sorting-page tests, `AIAssistantRail.context.test.ts` (6: context, honest list, nothing sent on open, by-context chips, sent only when chosen, fresh on account change) |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. The sandbox has no assistant provider, so the chips are shown disabled in captures. |

## Visual evidence

`docs/redesign/phase-10/before/` and `after/` with `measurements.json`; `compare/` (out of git) pairs them.

| File | Shows |
|---|---|
| `01` | Automatic inbox sorting: account, status and outcome first, provider beside |
| `02`, `03` | Usage and model details, dark and light |
| `04`, `05` | Preview: what would happen, with Continue/Cancel; results with the "nothing was moved" note |
| `06`–`08` | Ask Zajel in the Inbox, on a message, and in the calendar |
| `09` | Ask Zajel settings with the new names |
| `10`, `11` | Phone; 200% zoom |

## Gaps (missing contracts) and open decisions

1. **Apply a preview.** Proposal: `POST /api/jev/apply` taking a preview id the server kept, plus optional per-message overrides. It sets tab keywords only for messages still where the preview saw them, skips any already in that tab (no duplicate writes), returns per-message results so failures can be retried alone, records overrides as your corrections and Jev's own picks as Jev's decisions (not yours), and expires the preview after use. Affects: Apply, corrections, partial-failure retry.
2. **Composer assistance.** Improve wording, shorten, tone, translate and missing-attachment checks need an endpoint that returns a proposed edit for review before replacing anything.
3. **Needs a reply** (shared with Phase 09 gap 1).
4. **Cancelling a running preview** would need the server to stop judging when the request is abandoned. Today Cancel exists only before Continue, which is when nothing has been sent.
5. The assistant panel's own title still reads "Zajel" (the name), while the rail button and settings say "Ask Zajel". Change it if you prefer one wording.

## Changed paths

```
src/routes/(app)/settings/inbox-tabs/+page.svelte, +page.server.ts (+ test)   sorting section, preview consent, details
src/lib/sorting/summary.ts (+ test)                    new: status, outcome, batch label
src/lib/server/db/queries/jev-decisions.ts             read-only lastDecidedAt
src/lib/components/JevBackfill.svelte                  hint names the renamed switch
src/lib/assistant/suggestions.ts                       new: suggestions by context
src/lib/components/AIAssistantRail.svelte (+ context test, page fixture)   context chips, fresh on account change
src/lib/config/settings-nav.ts (+ test)                Ask Zajel, Intelligent search, Activity history; old names as aliases
src/routes/(app)/settings/assistant/+page.svelte, SearchSection.svelte   renamed headings, same ids
```

## Rollback

Revert this phase's commit ("Redesign phase 10: automatic sorting and Ask Zajel"). No stored data, endpoints, permissions or settings keys changed; the one new query only reads. Sandbox only: `.claude/launch.json` (uncommitted) now starts the review server with `JEV_MOCK=1`.
