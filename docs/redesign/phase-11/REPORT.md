# Zajel redesign — Phase 11 handoff: Interaction quality and release

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 11, review §§20 and 22, plus the cross-phase regression and the reconciliation of all 23 review sections. Starting revision `b330e5d` (Phase 10). Committed locally on branch `phase-11-interaction-release`, stacked on Phase 10. Nothing pushed, merged or deployed.

## Result

**Ready for review. Release recommendation: not yet. Two blockers need you, not code** (see "Release blockers"): Safari hasn't been tested at any phase, and CI's Node versions haven't been run locally. Everything else in this phase is done or listed as deferred with a reason.

## 11A — Menus, commands and recovery

### Menu reproduction (before fixing)

The reported sequence was run exactly: open Filter, press Escape, open the New chevron. It was checked on screen and in the accessibility tree, in Chromium. **It does not reproduce, before or after this phase:** the menus were already rebuilt on one shared, accessible menu in Phases 02–03.

| Step | Result (before = Phase 10 code, after = this phase) |
|---|---|
| Filter opens | One menu ("Filter messages"), present in the accessibility tree |
| Escape | No menu in the page or the accessibility tree; focus back on Filter |
| New chevron | One menu ("Create"); focus on its first item |
| Escape again | No menu; focus back on the chevron |
| Outside click (on the search field) | Menu closed; **the search field keeps focus** |
| Keyboard only | Tab reached Filter; Enter opened it with focus on "All"; ↓ moved to "Unread"; Escape closed it and returned focus |
| Nested submenus | None exist in the app (Move to… opens a picker, not a submenu), so inside-out closing has nothing to apply to |

**Safari was not available**, and the original report was from Safari. This is the first release blocker: please repeat these six steps in Safari.

### Keyboard access
- **`?` opens a searchable list of keyboard shortcuts**, from anywhere except while typing. It lists only what is actually wired: / and ⌘K (Ctrl+K elsewhere) search; ⌘↵ sends in the composer; the calendar's T, D, 3, F, W, M, C and ←/→; menu and divider keys. Escape closes it and puts focus back; focus stays inside while it's open.
- **⌘K is also a command menu.** It still focuses search, as before (and as the reader's hint says). The search panel now lists commands: New message; Go to Inbox, Starred, Drafts, Sent, Archive, Calendar, Contacts; Open Settings; Keyboard shortcuts. All show while the field is empty, and matching ones while typing ("draf" → Go to Drafts). Operators like `from:` are never mistaken for commands.
- **Typing is protected:** single-key shortcuts (?, /, and the calendar's) ignore key presses in fields, rich editors, anything with `role="textbox"`, and **input-method composition** (Arabic and other IMEs: `isComposing` / key code 229). Previously the calendar's keys fired inside a rich editor, and / ignored composition.
- **Shortcut preferences:** none exist (a `keyboard_shortcuts` cookie was retired long ago, "never built"), so there is nothing to respect yet. The only new single key is `?`.

### Undo
- **Archive, Move to Trash and Move to a folder now say what happened, with Undo**: "Archived", "3 messages moved to Trash", "Moved to Receipts". This works from a row's own buttons and from bulk actions.
- **Offered only when it can be honest:** the list must be a folder that every message is actually in (Inbox, a custom folder, Archive, Junk). There is no Undo from Search, Starred or a label list (where a message's folder isn't the list's), for adding a label, or for deleting for good, which keeps its existing confirmation.
- **Reversal:** Trash comes back through the existing per-message `restore` (to the original folder, labels kept); Archive and Move come back with one move to the original folder. Each notice keeps its own messages, so quick successive actions undo separately, and a second press of the same Undo does nothing. A failed reversal says so ("Couldn't undo for 2 messages. They are still where you moved them.") instead of claiming success. The notice stays 8 seconds, separate from animation timing.
- **Proven live:** archived e03 from the Inbox → "Archived · Undo" → Undo → "Back in Inbox" and the row returned. Unit tests cover each reversal, partial failure, double press and successive actions.
- **Restoring selection** after Undo is not done (the list refreshes); recorded as deferred.

### Details
- **Failed and missing pages keep the shell:** a new in-app error page shows inside the app (folders and rail stay) with "This couldn't load" and **Try again** / **Go to Inbox**. When the device is offline it says "You're offline" instead, and "This page isn't here" for 404s. It never says the mailbox is empty. Previously any failure replaced the whole app with a bare page.
- **A folder that doesn't exist is now a 404**, not "This folder is empty" (found during this phase's checks: a stale or deleted folder link used to show an empty folder titled "Unknown").
- Icon-only actions touched in Phases 02–11 have accessible names and tooltips; the menu and shortcut dialogs are labelled.
- **Avatars and logos:** the initials fallback and the external-logo preference (Phase 06) were left unchanged.

## 11B — Timing and accessible motion

One set of tokens (`--duration-*`, `--ease-*` in `layout.css`; `$lib/motion` for Svelte transitions):

| Interaction | Target | Now (measured live) |
|---|---:|---|
| Email row hover | 100 ms | `0.1s cubic-bezier(0.2, 0, 0, 1)` (was 0.15s) |
| Button hover and icon colour | 120 ms | `.btn` and every `transition-colors` use 120 ms, standard curve (Tailwind's default was 150 ms) |
| Dropdown opening | 150 ms | `menu-in 0.15s`, entry curve (was none) |
| Tab underline, reader, modal | 180 ms | Token available (`--duration-panel`); the tab slide keeps its existing sheet curve |
| Toast entrance | 200 ms | 200 ms entry curve, 120 ms exit curve (was 180/120 linear) |
| Sidebar collapse, composer entrance | 220 ms | Composer: 220 ms entry, 120 ms exit (was 200/140) |
| Assistant entrance | 240 ms | 240 ms entry curve (was 200) |

**Reduced motion** keeps fades and removes travel and scaling: menus use `menu-fade` only, the composer and Zajel windows fade without growing, and notices fade without rising. **Off** removes animation (row transitions measured as `none 0s`; Svelte transitions get duration 0). The tab underline and sidebar keep their own existing timings; changing them would mean touching the FLIP slide, which was out of reach for this pass (deferred).

## 11C — Empty states

| Location | Copy now |
|---|---|
| Inbox (no tabs, or Important) | You're all caught up |
| Drafts | No unfinished messages |
| Send Later | No scheduled messages |
| Starred | Star messages to find them here |
| Search | No messages match your search (Phase 09) |
| Deleted Items | "<the account's own folder name> is empty" (e.g. Deleted Items, Trash) |
| A quick filter hiding messages | "No unread messages here" (or starred, with attachments), plus **Show all messages** to clear the filter. Never "empty" |
| A failed or missing page | In-app error page (above). Never "empty" |

Localization: the strings are English only, like the rest of the app; there is no translation system to add them to (deferred).

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Menu reproduction with keyboard and pointer | **Pass in Chromium**; Safari not tested (blocker 1) | `01`; `afterFilterOpen` … `keyboard` |
| Shortcuts don't fire while typing English or Arabic | **Pass.** `?` typed in search stayed a character; composition and fields tested for ?, /, calendar keys | `questionMarkWhileTyping`; `ShortcutHelp.test.ts`, `SearchInput.test.ts` |
| Hidden menus are absent from the accessibility tree | **Pass**, live (`inAx: false` after Escape) and by construction (menus and dialogs aren't rendered while closed) | `afterEscape` |
| Every displayed Undo is proven reversible | **Pass**, live and unit-tested; no Undo where reversal isn't reliable | `02`, `03`; `afterArchive`, `afterUndo`; `mail-undo.test.ts`, `EmailList.test.ts` |
| Focus and selection recover after an interrupted action | **Partly.** Focus returns from menus and the shortcut dialog; list selection after Undo isn't restored (deferred) | tests |
| Slow, empty, offline and failed states are distinct | **Pass** for empty, filtered, offline, failed and missing (tested). "Slow" keeps the shell and the existing loading behaviour; no new skeletons were added | `06`–`08`; `error-page.test.ts` |
| Shared checks across views, default and reduced motion, narrow and wide, both themes, returning and fresh profile | **Pass in Chromium.** Captured: 1440 and 1920 wide, 390 phone, 200% zoom, dark and light, reduced motion, a returning profile (the review session) and a fresh one (only the sign-in cookie kept, local storage cleared: defaults to dark, inbox, three panes). No horizontal overflow at 200% | `final`, `fresh`, `narrow` groups |
| Compare with the Phase 01 baseline | **Pass.** See below | `vs-phase-01-baseline/` |

### Identity check against Phase 01 (review §23)

| Kept | Measured now |
|---|---|
| Lowercase wordmark | "zajel." |
| Default three-pane layout | List and reading pane present by default |
| Right rail | Present (Mail, Calendar, Contacts, Ask Zajel, Settings) |
| Rounded workspace | 20 px corner radius |
| Default blue accent | `#2563c7` |
| Custom folders | Clients (with nested Harbour & Co › Contracts › an Arabic subfolder), Travel, Receipts |
| Integrated assistant | Ask Zajel in the rail and on messages |
| Resizable panes | 2 separators (sidebar and list), keyboard-resizable |

Side-by-side images of Phase 01 "before" and today are in `docs/redesign/phase-11/vs-phase-01-baseline/` (7 pairs: 1440 empty and selected, light, 200%, phone, 1920, reduced motion).

## Release blockers (need the owner)

1. **Safari.** No phase was tested in Safari or WebKit, and the menu issue was reported there. Repeat the six-step menu check, plus composer modes, search chips and the appearance preview, in Safari before production.
2. **CI's Node versions.** CI runs Node 22/24; only Node 26 was available here. With Node 26's built-in web storage switched off, all 2,478 tests pass. Run `npm test` on 22 or 24 (or let CI run on a branch) before merging.

No code defect found in this phase is open as a blocker.

## Deferred features (not blockers)

- **Apply a sorting preview**: proposed contract in Phase 10.
- **Quiet hours**: proposed contract in Phase 07.
- **"Needs a reply"** signal for search and Ask Zajel: Phases 09 and 10.
- **Composer assistance** (wording, tone, translate, missing attachment): Phase 10.
- **Remote push-device removal; rule last-run times; attachment file-type search**: Phases 07, 08 and 09.
- **Undo restoring list selection; tab underline and sidebar on the shared motion tokens; skeletons for long loads; translations**: this phase.
- **Menus and popovers on the raised surface colour, and the four light-mode contrast pairs**: Phase 01 open decisions, unchanged.

## Reconciliation of all 23 review sections

| § | Topic | Phase | Status | Evidence |
|---|---|---|---|---|
| 01 | Overall assessment | 01, 11 | Done | Phase 01 baseline; `vs-phase-01-baseline/` |
| 02 | Dark palette | 01 | Done (light-mode contrast pairs open) | phase-01 measurements |
| 03 | Typography | 01 | Done | phase-01 read/unread/mixed-script captures |
| 04 | Inbox experience | 02 | Done | phase-02 previews, actions, three densities |
| 05 | Compose placement | 03 | Done | phase-03 Create button, alternate actions |
| 06 | Empty reading pane | 03 | Done | phase-03 pigeon, verified hints |
| 07 | Inbox categories | 02 | Done | phase-02 full names, overflow menu |
| 08 | Sidebar | 03 | Done | phase-03 nested folders, muted colours |
| 09 | Composer | 04 | Done | phase-04 modes, save and retry |
| 10 | Search | 09 | Done (needs-reply, file type deferred) | phase-09 editable filters, local plain language |
| 11 | Settings experience | 05 | Done | phase-05 grouped nav, every original address |
| 12 | Appearance | 06 | Done | phase-06 preview parity, persistence |
| 13 | Messages and composer settings | 04 | Done | phase-04 timing presets, old values |
| 14 | Notifications | 07 | Done (quiet hours withheld, proposed) | phase-07 channel states, devices |
| 15 | Classification | 10 | Done (apply withheld, proposed) | phase-10 consent, mock preview, no writes |
| 16 | Zajel AI | 10 | Done (composer suggestions deferred) | phase-10 suggestions by context |
| 17 | Folders, labels and rules | 08 | Done | phase-08 look-alike rules |
| 18 | Calendar | 07 | Partly: week start and notification link; other options need storage | phase-07 gap list |
| 19 | Security and accounts | 08 | Done | phase-08 protection summary |
| 20 | Micro-interactions | 11 | Done in Chromium (Safari blocker) | this report, 11A and 11B |
| 21 | Design system | 01 (+ each phase) | Done | tokens; shared ActionMenu, WithPreview, motion tokens |
| 22 | Product details | 11 | Done (deferred items above) | shortcuts, Undo, empty and error states |
| 23 | What to keep | 01, 11 | Done | identity table above |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged since Phase 01) |
| `npm test` (Node 26) | 2,469 of 2,478 pass; the 9 failures are the known Node 26 storage issue |
| `npm test` with `--no-experimental-webstorage` | **2,478 of 2,478 pass** |
| `npm run build` | Pass |
| New tests | `mail-undo.test.ts` (9), `ShortcutHelp.test.ts` (5, including typing, composition and focus return), 3 command tests in `SearchInput.test.ts`, 5 in `EmailList.test.ts` (bulk Undo, no Undo for permanent delete, filtered empty with Show all, folder name, Starred), `error-page.test.ts` (3), `motion.test.ts` (3) |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. |

## Visual evidence

`docs/redesign/phase-11/before/` (Phase 10 code) and `after/` with `measurements.json`; `compare/` (out of git) pairs them; `vs-phase-01-baseline/` (in git) pairs today with Phase 01.

| File | Shows |
|---|---|
| `01` | New menu opened right after Filter and Escape |
| `02`, `03` | Archived with Undo; back in the Inbox |
| `04`, `05` | Keyboard shortcuts (?); command menu (⌘K) |
| `06`, `07` | A filter hiding messages, with Show all; Drafts empty |
| `08` | A missing folder, inside the app |
| `01-dark-1440…` to `14-fresh-profile` | Final regression set (wide, light, reduced motion, phone, 200%, fresh profile) |

Note on sandbox state: the before run archived one fixture message (that build had no Undo); it was moved back to the Inbox afterwards. Earlier review captures also opened messages, so some fixtures now read as read.

## Changed paths

```
src/lib/undo/mail-undo.ts (+ test)                     new: honest Undo for archive, Trash, move
src/lib/components/EmailRowActions.svelte, EmailList.svelte (+ test)   Undo; empty states; filter-aware empty with Show all
src/lib/shortcuts.ts, src/lib/components/ShortcutHelp.svelte (+ test)  new: ? help, typing and IME guard
src/lib/components/SearchInput.svelte (+ test)         ⌘K commands; IME-safe /
src/routes/(app)/calendar/+page.svelte                 calendar keys leave typing alone
src/routes/(app)/+layout.svelte                        mounts the shortcut help
src/routes/(app)/+error.svelte (+ error-page.test.ts)  new: in-app error, offline and missing states
src/routes/(app)/folder/[id]/+page.server.ts           unknown folder is a 404, not an empty folder
src/lib/motion.ts (+ test), src/lib/transitions.ts     new: timings and curves; reduced and off
src/routes/layout.css                                  motion tokens, menu entrance, row and button timings
src/lib/components/ToastContainer.svelte, ActionMenu.svelte, AIAssistantRail.svelte, composer/ComposerShell.svelte   shared timings
```

## Rollback

Revert this phase's commit ("Redesign phase 11: interaction quality and release"). No stored data, endpoints, permissions or preferences changed. The one server-visible change is that an unknown folder address now returns 404 instead of an empty list.
