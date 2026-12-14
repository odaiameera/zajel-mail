# Zajel redesign — Phase 09 handoff: Search and editable filters

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 09, review §10. Starting revision `327f499` (Phase 08). Committed locally on branch `phase-09-search`, stacked on Phase 08. Nothing pushed, merged or deployed.

## Result

**Ready for review.** Search now shows the criteria behind its results as filters that can be edited, removed and brought back. It reads a small, exact set of plain-language phrases (dates by when mail arrived, and attachments) locally, marks them **Inferred**, and says plainly what it can't do. **No provider or model is involved:** the plain-language reading is a local parser on the server, so the words never leave it and no new data path exists.

## What search can verifiably do (inventory)

| Capability | Supported | How |
|---|---|---|
| Sender, recipient, Cc, subject, body, words | Yes | JMAP filter (`from:`, `to:`, `cc:`, `subject:`, `body:`, text) |
| Folder, label, Inbox tab | Yes | `in:`, `label:`, `tab:` |
| Unread, read, starred, has an attachment | Yes | `is:`, `has:attachment` |
| Received on or before / after a day | Yes | `before:`, `after:`; **now in the person's own time zone** (see below) |
| Meaning-based ranking | Yes, when enabled | Existing hybrid search ("Best matches first") |
| Attachment file type (PDF, image) | **No** | Not a filter field; "PDF" is matched as a word and the page says so |
| Dates mentioned *inside* a message ("next week" for a flight) | **No** | Said plainly; the rest of the search runs |
| "Waiting for my reply" / "haven't replied to" | **No** | Said plainly; the rest of the search runs |

## User-visible changes

- **Editable filters** above the results (`SearchCriteria`): each recognised operator is a chip in words ("From: ortega", "Received on or after: 2026-11-01", "Has attachment"). Plain words and quoted phrases are kept as written, in their own neutral chips.
  - **Edit:** click a chip, or press Enter on it, to change its value; Enter saves, Escape cancels and returns focus to the chip. **Remove:** the × button, or Delete/Backspace on the chip.
  - **Keyboard:** the chips are one Tab stop; Left/Right/Home/End move between them.
  - **Nothing is lost:** after an edit, "Back to '…'" restores the query as first searched (kept in the address as `orig`). "Clear all" returns to the Inbox, as before.
- **Plain language, marked Inferred:** "contract renewal last month" becomes the date filters plus the words, with a line: **Inferred** "last month" → Received 1–30 November 2026 (Europe/Dublin) · *Make it an exact filter*. Supported phrases: today, yesterday, this/last week (following the chosen week start), this/last month, this/last year, and "attachments" (with "PDF" etc. kept as a word, and the page says why).
- **Honest about what it can't do:** "flight confirmations next week" says that's about what a message says, not when it arrived, that search can't read dates inside messages, and that it's showing matches from any date. "emails I haven't replied to" says search can't tell yet which messages are waiting for a reply.
- **Results are announced:** a polite live region states the count and the criteria ("3 messages for …; words: contract renewal. 'last month' was read as: …"), or "Nothing left to search for" with the reason.
- **Search panel:** while typing, folders whose name matches the last word offer "Search in Clients". Empty, the panel lists the operators it understands and two plain-language examples.
- **Recent searches are kept per mail account**, on this device only, last 8. Clear removes that account's list and the old shared list (whose account can't be known). Nothing is sent anywhere.
- **Dates follow the person's time zone.** `after:` and `before:` used to run midnight to midnight UTC; they now use the zone the browser already leaves for the calendar (`calendar_tz`). Without it they stay UTC, and inferred dates say "(UTC)".

**To reproduce locally:** open the calendar once (to set the zone cookie), then search "contract renewal last month", "attachments this year", "flight confirmations next week". Edit a chip from the keyboard.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Results come only from supported criteria; inferred dates show their resolved range | **Pass.** "contract renewal last month" → after 2026-11-01, before 2026-11-30, words "contract renewal": 3 messages (the three November "Contract renewal" fixtures; December's "Signed contract" is excluded by date). "attachments this year" → 8 messages with attachments. | `01`, `02`; `lastMonth`, `attachmentsThisYear` |
| Unsupported meaning is said plainly | **Pass**, for both examples, live and in unit tests. | `06`, `07`; `nextWeek`, `notReplied` |
| Editing, removing, restoring and clearing never lose the original query | **Pass.** Live: from:ortega → edited to from:harbour by keyboard (address keeps `orig=from:ortega invoice`), Escape changed nothing and returned focus, "Back to" restored it. Unit tests cover edit, cancel, remove, restore. | `04`, `05`; `afterEdit`, `afterEscape`, `afterBack`; `SearchCriteria.test.ts` |
| Keyboard path | **Pass.** Tab reached the first chip, Enter opened the edit with focus in it, Enter saved. | `reachedChipByTab`, `editing` |
| Screen reader hears criteria and result counts | **Pass**, live region asserted in tests and live. | `status` fields |
| Mixed-language and exact terms | **Pass.** "العقد Contract" found "مراجعة العقد — Contract v3"; "Flight 204" found the Arabic-titled booking; Arabic-Indic digits and operators in quotes are never reinterpreted (unit tests). | `mixedLanguage`, `exactPhrase`; `interpret.test.ts` |
| Overnight and DST, Europe/Dublin, controlled clock | **Pass.** Both 2026 clock changes resolve to the right midnight; a 23-hour spring day is covered exactly; "today" at 23:30 UTC is a different day in Asia/Dubai; week start Saturday vs Monday. | `build-filter.test.ts`, `interpret.test.ts` |
| Recent searches separated by account | **Pass.** Stored under `recent-searches:<account id>`; clearing one account leaves others. | `recentKeys`; `recent-searches.test.ts` |
| No external requests, no message text in logs | **Pass.** No provider call exists in this path; nothing new is logged. | code |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,426 of 2,435 pass; the 9 failures are the known Node 26 storage issue (the new storage test uses its own in-memory storage, so it doesn't add to them) |
| `npm test` with `--no-experimental-webstorage` | **2,435 of 2,435 pass** |
| `npm run build` | Pass |
| New tests | `interpret.test.ts` (8), `SearchCriteria.test.ts` (9), `recent-searches.test.ts` (3), 3 new `build-filter.test.ts` tests (UTC unchanged, a person's midnight, Europe/Dublin DST) |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. |

## Visual evidence

`docs/redesign/phase-09/before/` and `after/` with `measurements.json`; `compare/` (out of git) pairs them.

| File | Shows |
|---|---|
| `01` | "contract renewal last month": chips, Inferred line, 3 results |
| `02`, `03` | "attachments this year", dark and light |
| `04`, `05` | Editing a chip by keyboard; after the edit, with "Back to" |
| `06`, `07` | "flight confirmations next week" and "emails I haven't replied to" |
| `08`, `09` | Search panel: empty (operators listed); typing "clie" (folder match) |
| `10`, `11` | Phone; 200% zoom |

## Gaps and open decisions

1. **Needs a reply.** Proposal: a server-side "awaiting reply" signal (last message in the thread is from someone else, unanswered after N days), exposed as `is:awaiting-reply`. Not built here.
2. **Attachment type.** Proposal: index attachment MIME types and add `filetype:pdf`. Until then "PDF" is a word match, and the page says so.
3. **Dates inside messages** would need content extraction; out of scope.
4. **Saved searches** aren't in this phase. Recent searches are per account; saving one as a smart folder would be a separate feature.
5. **Time zone source.** The zone comes from the calendar's cookie, which is set the first time the calendar is opened. A visible "Dates are in UTC" note appears until then. Setting the cookie on first app load would remove the need; that's a one-line change outside this phase's files.

## Changed paths

```
src/lib/search/interpret.ts (+ test)                   new: local plain-language reading
src/lib/search/build-filter.ts (+ test)                days in the person's time zone (zonedMidnight)
src/lib/components/SearchCriteria.svelte (+ test)      new: editable criteria, inferred and unsupported lines, live summary
src/routes/(app)/search/+page.server.ts, +page.svelte  interpretation, zone, original query; criteria and honest empty state
src/lib/components/SearchInput.svelte                  folder matches, operator help, per-account recents
src/lib/utils/recent-searches.ts (+ test)              per-account storage
```

## Rollback

Revert this phase's commit ("Redesign phase 09: search and editable filters"). The only stored change is the recent-searches key in each browser (`recent-searches:<account>`). Reverting goes back to reading the old shared key, and the per-account lists are simply left unused. No server data, endpoints or permissions changed.
