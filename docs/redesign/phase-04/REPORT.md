# Zajel redesign — Phase 04 handoff: Composer and message preferences

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 04, review §§9 and 13. Starting revision `2689090` (Phase 03). Committed locally on branch `phase-04-composer`, stacked on Phase 03. Nothing pushed, merged or deployed.

## Result

**Ready for review.** State handling came first and is tested (12 save-queue tests, 4 mode tests). The presentation sits on top of it. One preset the review asks for is unsupported and stays out of the UI: a Custom choice for Undo send, which the server only accepts from its fixed list.

## User-visible changes

- **Three ways to write, one draft.** A new message opens in the **empty reading pane** (Integrated) when there is one. A reply or forward opens **Floating**, in the corner, beside the mail it answers. **Focus** is full screen. The header buttons switch between them: Pop out and "Write in the reading pane" between Integrated and Floating, Focus and Leave focus (Escape also leaves). The composer and its editor stay the same object throughout, so recipients, text, formatting, attachments, signature, selection and undo history all go along. The last mode someone picked is remembered on this device and used when available. If the reading pane goes away (a message opened in it, the pane switched off, the window narrowed), the message moves to Floating without the remembered choice being forgotten.
- **Save status you can trust.** Beside Save draft: "Saving…" while a write is on its way, "Saved just now" (then "Saved 3 minutes ago") once the latest content is saved, and nothing while there are newer edits. On failure: "Couldn't save" with a **Retry** button. Saves happen one at a time; a save asked for during an autosave waits and then writes the newest content, with the draft id the first save got, so no second draft is made. An older response can never mark newer edits saved. Closing waits for a save under way. Autosave still uses the interval from Settings.
- **Controls.** Send, Send later, Attach, **Aa** (shows or hides the formatting bar; remembered on this device), **direction** (now always in the footer rather than inside the formatting bar), link, emoji, importance, signature and Discard are all on the footer. The formatting bar's own More menu is unchanged. The subject is a little larger and semibold, and the body has more room around it (20 px sides, 16 px top). With only one address to send from, a **From** link reveals it (there is nothing to choose). The signature shows slightly muted in the editor only; the message's HTML is unchanged.
- **Settings → Messages & composer.**
  - "Conversation view" is now "Group related emails into a single conversation".
  - **Mark as read:** Immediately, After 2 / 5 / 10 seconds, **Never automatically** (new, stored as its own value `never`), or Custom (seconds, to the tenth). A stored value that isn't a preset shows as Custom with that exact value; the sandbox's 1 s default shows as "Custom 1".
  - **Save drafts every:** 5, 10, 30 or 60 seconds, or Custom (5–120).
  - **Undo send** keeps its presets.
  - The deleted-mail section uses the account's own folder name, "Deleted Items" in the sandbox.

**To reproduce locally:** with no message open, click New message (it opens in the reading pane); use Pop out, Focus and Escape; type, Save draft; open Settings → Messages & composer.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Switch all three modes mid-edit with two recipients, an attachment, the signature and Arabic text: one draft, correct account, intact formatting, no duplicate signature; reopen the saved draft | **Pass.** Integrated → Floating → Focus → Escape (Floating) → Integrated: the editor's HTML was identical at every step, with 1 signature and the attachment present throughout. After Save the server held **exactly one** draft, in the sandbox account's Drafts, with both recipients, the attachment, bold text, the Arabic line and one signature. Closed and reopened from Drafts (Edit draft): same subject, recipients, attachment, text and single signature, and still one draft. | `04`–`09`; `measurements.json › modeSteps, draftsOnServer, reopened, draftsAfterReopen` |
| Simulate an offline save, retry, out-of-order responses and close during save: no false success, lost edits or duplicate draft | **Pass.** Injected server failure: "Couldn't save" with Retry, and nothing written. Retry after clearing it: "Saved just now", one draft. Browser offline: "Couldn't save". Close during a slow (1.5 s latency) save: the composer waited, then closed, with one draft. Out-of-order responses can't happen (saves are serialised) and an older response can't mark newer edits saved: both are unit-tested, as are a new message opened during a save and an offline write. | `10`, `11`, `12`; `failedSave`, `afterRetry`, `offlineSave`, `closeDuringSave`; `src/lib/composer/save-queue.test.ts` |
| Validate sending and scheduling with a stub only | **Pass.** The mock's stub records submissions and sends nothing. Send: the composer closed, and after the 10 s Undo send window the stub had recorded exactly one submission. Send later: a pending scheduled send in the future was created, then cancelled through the app's API, with 0 submissions. | `16`, `16b`; `sendStub`, `scheduled`, `scheduleCancel`, `scheduleSubmissions` |
| Existing numeric preferences round-trip exactly | **Pass.** A stored value shows as its preset or as Custom with the exact value, and is sent only when changed. Unit tests: 1000, 1500, 2500, 7300 and 9900 ms; autosave 7, 15, 45 and 120 s; a stored 45 s left untouched when another setting is saved; Never as -1 ↔ `never`. | `timing-presets.test.ts`, `mail-prefs.test.ts`, `settings/messages/*.test.ts` |
| User text and message HTML are unchanged by visual styling | **Pass.** The muted signature and the new padding are editor CSS only; the saved draft's HTML carried the signature and text as typed. | `draftsOnServer` |
| Show the normal, expanded-toolbar and save-failure states | **Shown.** | `13` (expanded), `14` (collapsed with Aa), `10` (failure), `07` (saved) |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,349 of 2,358 pass; the 9 failures are the known Node 26 storage issue (same files as the baseline) |
| `npm test` with `--no-experimental-webstorage` | **2,358 of 2,358 pass** |
| `npm run build` | Pass |
| New tests | `save-queue.test.ts` (12: stale response, serialised saves carrying the first draft id, no out-of-order, failure and retry, offline, message switched mid-save, close during save, declined save, no rewrite when unchanged, and the status wording), `modes.test.ts` (4), `timing-presets.test.ts` (5), 3 more in `mail-prefs.test.ts`, 6 more in the Messages settings tests. The existing settings tests were updated to go through the preset menus and still guard the same behaviour (only changed values sent, limits refused, rounding, Discard). |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. |

**About the sandbox:** the first run of this phase's checks showed every save as "Couldn't save". That was my mock mail server's fault, not the app's. It answered successful writes with an empty `notCreated: {}` where real JMAP servers send `null`, and the app reads any non-null value as a failure. The mock now answers like a real server, and this phase's baseline save captures were redone against it.

## Visual evidence

`docs/redesign/phase-04/before/` and `after/` with `measurements.json`; `compare/` (out of git) pairs them where both exist. Before this phase a new message always opened Floating, and a failed save showed "Not saved" with no Retry.

| File | Shows |
|---|---|
| `01`–`03` | New message opening (before Floating, after Integrated), filled, and Focus |
| `04`–`06` | The same draft Integrated, Floating and in Focus |
| `07`–`09` | Saved just now; the Drafts folder; the draft reopened |
| `10`–`12` | Couldn't save with Retry; saved after Retry; offline |
| `13`, `14` | Formatting bar shown and hidden (Aa) |
| `15` | From revealed and right-to-left writing |
| `16`, `16b` | After Send (stub); the Send later menu |
| `17`, `18` | Settings → Messages & composer |
| `19`, `20` | Phone composer; light theme |

## Open decisions

1. **Undo send has no Custom choice.** The server accepts only its fixed list (Off, 5, 10, 20, 30 s), so Custom stays out of the UI. Proposed follow-up: let `UNDO_SEND_CHOICES` take any whole number of seconds in a range, then add Custom.
2. **Where the remembered mode and the Aa state live.** They are stored on this device (browser storage), not as account preferences, so they aren't in Backup & reset and don't follow the person to another browser. Making them account preferences would add two stored keys.
3. **Opening a draft from Drafts** still goes through the reader's Edit draft button, which then opens Floating (a message is open in the reader). Opening drafts straight into Integrated would change the Drafts folder's behaviour.
4. **The assistant and an integrated composer** share the reading pane's corner: opening the assistant folds the composer to its bar, as it already did for Floating.
5. **"Saved just now" ages by the minute**: the app's clock store ticks once a minute.

## Changed paths

```
src/lib/composer/save-queue.ts (+ test)        new: one save at a time, honest status
src/lib/composer/modes.ts (+ test)             new: which mode a message opens in; remembered mode and Aa
src/lib/stores/reader-slot.ts                  new: the empty reading pane, for Integrated mode
src/lib/stores/compose.ts                      integrated mode; openCompose picks the mode
src/lib/components/composer/ComposerShell.svelte   save queue, status and Retry, modes, Aa, direction, From, subject, padding, signature
src/lib/components/EmailList.svelte            registers the empty reading pane
src/lib/components/EmailDetail.svelte          Never automatically: no mark-read timer
src/lib/mail-prefs.ts (+ test)                 MARK_READ_NEVER, stored as "never"
src/lib/settings/timing-presets.ts (+ test)    new: presets ↔ stored values
src/routes/api/preferences/mail/+server.ts     stores Never as "never"
src/routes/(app)/settings/messages/+page.svelte, ComposerSection.svelte (+ tests)   presets, Custom, Never, labels, Deleted Items name
src/routes/(app)/+layout.svelte                the assistant and an integrated composer give way to each other
```

## Rollback

Revert this phase's commit ("Redesign phase 04: composer and message preferences"). Preferences stay compatible: presets and Custom values are stored exactly as before. A stored `never` would be read by the old code as unreadable, so it falls back to its 1 s default: no breakage. The remembered mode and Aa state are browser-storage keys (`zajel.composer-mode`, `zajel.composer-formatting`) that the old code ignores. Drafts are ordinary JMAP drafts. No migrations, jobs or permissions.
