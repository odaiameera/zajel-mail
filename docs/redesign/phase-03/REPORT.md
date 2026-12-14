# Zajel redesign — Phase 03 handoff: Compose, sidebar and empty reader

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 03, review §§5, 6 and 8. Starting revision `dab7b1e` (Phase 02). Committed locally on branch `phase-03-compose-sidebar-reader`, stacked on Phase 02. Nothing pushed, merged or deployed.

## Result

**Ready for review**, with three open decisions below (no creation entry inside Settings on desktop, the reader's width, and colour defaults for labels). The baseline reproduced the menu defect the review mentions: Filter ignored Escape, and after Filter → Escape → New, two menus were open at once. It is fixed here and covered by tests.

## User-visible changes

- **Create button at the top of each app's left column.** In Mail the main part says "New message" and opens the composer in one click; the chevron offers New message, New calendar event and New contact. Calendar's button starts an event, Contacts' a contact, with the same chevron. The button is 40 px high with a 10 px radius, 16 px padding and 14 px semibold text. It uses the accent fill (#2563C7, white text 5.7:1) instead of the proposed #3274DF (4.2:1, too low for a 14 px label). A second click while a message is being written brings that message back up rather than replacing it. Collapsed, the sidebar shows a square compose button and a small chevron.
- **Ask Zajel is on the right rail**, under Mail, Calendar and Contacts, with Settings still at the bottom. Rail icons are 18 px (20 px in the phone tab bar).
- **The floating corner buttons are gone on desktop** (1024 px and wider). Tablets (768–1023 px) keep the + button, since the left column is a drawer there; phones keep + and Zajel. The composer, its minimised bar, the assistant card and the settings save bar close up into the space the buttons left.
- **Folders:** nested folders step in 16 px per level for three levels, then 4 px a level, so deep names keep their room. Folder and label names take their own text direction, so an Arabic name such as "أرشيف ٢٠٢٥" reads correctly and sits next to its icon. Colours people chose are kept.
- **Folder controls:** hovering or focusing a folder or label shows a More button, which is always visible on touch screens. It offers Rename…, Colour and icon…, New subfolder… (folders only), Manage rules and Delete…. Each goes to the flow Settings → Folders & labels already uses: the same dialog, the same confirmation (naming the rules that file into it), and the rules list. System folders (Inbox, Sent, Drafts and the rest) get none. The Folders and Labels headings show New folder and New label buttons the same way.
- **Muted colours:** the folder and label dialog offers a row of seven muted colours first (Mist #6EA8FE, Lavender #A78BFA, Mint #50C9A3, Honey #E6B566, Blush #E8879C, Lagoon #62BED0, Slate #93A1B5), and a new folder starts on Mist.
- **Empty reader:** the pigeon from the app icon, "Select a message to read", and the one shortcut that exists: search with / or ⌘K (Ctrl+K off Apple devices). No other shortcuts are shown, because none exist yet (no compose key, no list navigation keys, no command menu). Nothing in the empty reader calls the assistant.
- **Filter menu:** Escape closes it and returns focus to the Filter button, and clicking elsewhere closes it without swallowing that click (it used to sit behind an invisible full-window button). It now uses the same menu as the rest of the app.

**To reproduce locally:** open Mail and use "New message" and its chevron; open Calendar and Contacts and use their buttons; click Ask Zajel on the rail; hover a folder; open the Filter menu and press Escape.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| One main click opens one composer; the chevron works independently | **Pass.** One click: 1 composer. A second click: still 1, same message (also unit-tested with a minimised composer). The chevron opens its menu without opening a composer; Escape closes it with focus back on the chevron. | `03`, `04`; `composersAfterClick`, `composersAfterSecondClick`, `createMenu*`; `CreateButton.test.ts` |
| New event, New contact and the assistant stay reachable on desktop, with the sidebar collapsed, and on mobile | **Pass.** Desktop: Mail, Calendar and Contacts each have the button; New event opened the event dialog and New contact the contact form. Collapsed sidebar: compose button and chevron. Phone: the corner's + and Zajel remain, and the drawer also has the Create button. Assistant: Ask Zajel on the rail opens it, and opening it made no assistant or AI requests. | `07`, `15`, `16`, `18`, `19`, `21`, `22`; `create_*`, `newEventDialog`, `newContactDialog`, `phoneCorner`, `phoneDrawerCreate`, `assistantAutoRequests` |
| A three-level tree reads clearly in both directions; folder colours and widths persist | **Pass.** Name positions 44 → 60 → 76 → 92 px (16 px steps; before 12 px). The Arabic fourth level reads right to left. The sandbox's chosen colours (Mist on Clients, Honey on Travel) were unchanged, and the sidebar stayed 224 px. | `08`; `tree` |
| Focus, touch and pointer expose equivalent management actions | **Pass.** Hover shows Collapse and More. Tab from a folder link reaches its More button. The More menu lists the five actions; Escape closes it with focus back on More. On touch screens the controls are always shown. | `09`, `10`, `11`; `folderHoverControls`, `folderMenu*`, `folderKeyboard` |
| Empty, selected and composing states never show overlapping prompts | **Pass.** The empty reader has one line and one hint. Selecting a message replaces it, and the composer floats above the list rather than inside the reader. There is no integrated composer yet (Phase 04), so nothing in the reader needs hiding. | `12`, `13`, `03` |
| Escape closes an open menu; recheck Filter followed by New or the chevron | **Pass (was failing).** Before: after Escape the Filter menu was still open, and opening + left two menus open. After: Escape closes Filter with focus back on its button, and the chevron then opens alone. | `20`; `afterFilterEscape`, `afterNewOpen` (before and after); `ListFilterBar.test.ts` |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,319 of 2,328 pass; the 9 failures are the known Node 26 storage issue (same files as the baseline) |
| `npm test` with `--no-experimental-webstorage` | 2,327 of 2,328 pass. The one failure was `search/worker.test.ts` "takes in an account switched on while another’s backlog is being embedded", a timing-based server test this phase doesn't touch; it passed 3 of 3 runs on its own, so it is flaky under full-suite load. |
| `npm run build` | Pass |
| New tests | `CreateButton.test.ts` (5: one composer, no replacement, chevron, app's own kind, Escape) and `ListFilterBar.test.ts` (3: Escape and focus, current choice, outside click without an overlay) |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. 1440×900, 1280×800, 1920×1080, 390×844, light, reduced motion. |

## Visual evidence

`docs/redesign/phase-03/before/` and `after/` (matching captures) with `measurements.json`; `compare/` has the pairs side by side (out of git). Fixture additions: an Arabic fourth-level folder (Clients › Harbour & Co › Contracts › أرشيف ٢٠٢٥) and two chosen folder colours.

| File | Shows |
|---|---|
| `01`, `02` | Inbox and sidebar top: before + and Zajel in the corner; after the Create button |
| `03`, `04` | One-click composer; the Create menu (before: the corner's + menu) |
| `05`, `06` | The rail and the assistant opened from it (before: from the corner) |
| `07` | Collapsed sidebar |
| `08`–`11` | Folder tree, hover controls, folder menu, keyboard focus on More |
| `12`–`14` | Empty reader at 1440 and 1920; 1280 |
| `15`–`19` | Calendar, Contacts and Settings; New event and New contact from their buttons |
| `20` | Filter, Escape, then the Create chevron |
| `21`, `22` | Phone Inbox and drawer |
| `23`, `24` | Light, with the tree expanded; reduced motion |

## Open decisions

1. **Creating from Settings on desktop.** The corner + used to be there on every page. With it gone on desktop, Settings (which has its own left column) has no Create button: New message is one click away in Mail. Should Settings get one too, or should a global keyboard shortcut come in Phase 11?
2. **Reader width.** At 1440 px with the default 224/420 px columns the reader is 52% of the window, against the roughly 61% in the reviewed window. Widths were not changed; they remain resizable.
3. **Label colours.** Labels with no chosen colour still get the existing automatic colours. Only the dialogs offer the muted set, and only new folders start on it. Switching the automatic colours would recolour existing labels for everyone.
4. **Rename and Colour and icon** open the same existing dialog, which edits all three together. They are listed separately, as the review asked, rather than building three separate dialogs.
5. **Tablets** keep the corner + because the sidebar is a drawer below 1024 px.

## Changed paths

```
src/lib/create-actions.ts                         new: one way to start a message, event or contact
src/lib/components/CreateButton.svelte (+ test)   new: the split Create button
src/lib/components/ZajelBird.svelte               new: the pigeon from the app icon, without its tile
src/lib/components/ListFilterBar.svelte (+ test)  rebuilt on ActionMenu (Escape, outside click)
src/lib/components/ActionMenu.svelte              focuses the checked item; keeps focus return safe
src/lib/components/Sidebar.svelte                 Create button, nesting steps, More menus, section Add, dir="auto"
src/lib/components/AppRail.svelte                 Ask Zajel, 18px icons
src/lib/components/CornerActions.svelte           phones and tablets only; shares startCreate
src/lib/components/calendar/CalendarPanel.svelte, contacts/ContactsApp.svelte   Create button at the top
src/lib/components/EmailList.svelte               empty reader
src/lib/components/modals/ColorGrid.svelte, CreateMailboxModal.svelte, src/lib/constants/colors.ts   muted colours, preset parent
src/lib/components/composer/ComposerShell.svelte, settings/SaveBar.svelte, src/routes/layout.css   corner spacing follows the buttons; .kbd
src/lib/components/Icon.svelte, src/lib/icons.ts   18px size; colour, new-subfolder, rules icons
src/routes/(app)/+layout.svelte                   assistant toggle passed to the rail
```

## Rollback

Revert this phase's commit ("Redesign phase 03: compose, sidebar and empty reader"). No stored data or preferences changed. Folders and colours created with the new controls are ordinary folders and colours, and stay valid after a revert. No migrations, jobs or permissions.
