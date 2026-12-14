# Zajel redesign — Phase 02 handoff: Inbox rows and categories

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 02, review §§4 and 7. Starting revision `4d4bad2` (Phase 01). Committed locally on branch `phase-02-inbox-categories`, stacked on `phase-01-visual-foundation`. Nothing pushed, merged or deployed.

## Result

**Ready for review.** Preview cleaning, three densities, quick actions and the category bar are in, with tests. Two limits are listed under open decisions: rows still expose quick actions to pointer and keyboard only (touch uses the reader's toolbar, as before), and the More menu holds only the two overflow actions the list supports.

## User-visible changes

- **Cleaner previews.** The row's preview drops preheader padding, leaked CSS, decorative separator runs ("======", "————"), a leading "View this email in your browser", and a repeat of the subject. The server's preview and the message are never changed; if cleaning would leave nothing, the original preview shows.
- **Three densities.** Comfortable (82 px, two preview lines), Standard (70 px, one line) and Compact (50 px, no preview), in Settings → Appearance. Standard is the default for a profile with no stored choice; a stored Comfortable or Compact is kept.
- **Row dividers** start under the text column instead of running under the avatars.
- **Starred rows** show a small gold star after the subject.
- **Quick actions on hover or keyboard focus:** Archive, Star (new), Remind me later, Mark read/unread, Delete, and More (new). More holds Move to… (the reader's folder and label picker) and, in a tabbed Inbox, Move to tab… (which used to be its own button). The toolbar now sits on the row's own colour, including the blue open row (it was grey there after Phase 01), and its buttons never open the message.
- **Checking a row** no longer nudges its content 2 px to the right: the blue edge is drawn inside the row.
- **Category bar:** Important, Updates, Newsletters and Promotions as text, all at one weight (500) so choosing a tab doesn't change any widths, with a 2 px underline and plain unread counts. All four fit at 420 px. When they don't fit (narrower column, phone, larger text), the bar keeps the active tab and a labelled "More" menu with the others and their counts. "Important" is unchanged, and so is how mail is classified.

**To reproduce locally:** open the Inbox; hover a row for the actions; change Settings → Appearance → Density; turn on Settings → Inbox tabs and narrow the list below about 400 px to see More.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| "Weekly digest ====== New dates inside" with subject "Weekly digest" gives "New dates inside"; "x = y + 2" survives; Arabic, emoji, empty and malformed samples tested | **Pass.** 16 unit tests, including Persian ZWNJ, Arabic-Indic numerals, family emoji with ZWJ, lone surrogates, unclosed `<style>`, code that uses braces, URLs with dashes. A further test runs 10,000-character near-miss inputs to guard against pathological slowdowns; it found and fixed one during development. In the sandbox the fixture rows clean to the expected text. | `src/lib/utils/preview-clean.test.ts`; `02-dark-preview-cleaning-rows`; `measurements.json › rows` |
| The same 50-message fixture scrolls without overlap or lost selection in each density; saved density survives reload | **Pass.** In each density, scrolled top to bottom and back: 50 rows, 0 overlaps, last row reachable, open message still open. Each density was saved through the app's API and reloaded twice before measuring; rows measured exactly 82 / 70 / 50 px. | `04-dark-density-*`; `measurements.json › densities` |
| With all categories enabled, names fit at 420 px | **Pass.** All four names and counts shown, no scrolling, underline 2 px, weight 500. Before: only the active tab had a name; the others were icons. | `09-dark-tabs-420`, `10-…-updates`; `tabs420` |
| At 320 px or enlarged text, overflow stays reachable and the active category stays clear | **Pass.** At 320 px the bar shows "Important 8" and "More 5"; the menu lists Updates 2, Newsletters 2, Promotions 1, and Escape closes it with focus back in the bar. At 125% text it collapses the same way and expands again at 100%. At 200% zoom (720 CSS px) all four fit. On a 390 px phone it uses More. Before: at 320 px the strip scrolled sideways. | `11`, `12`, `13`, `14`; `tabs320`, `tabs320Menu` |
| Hover, touch and keyboard actions cause no row jumps or unintended opens | **Pass for hover and keyboard; touch as before.** Hovering moved the subject 0 px and the row height 0 px. Clicking Star and Mark as read left the page on `/inbox` with nothing opened (Star applied). Tab from a row reaches its first action; Enter on More opens the menu with focus on the first item; arrows move; Escape closes it and focus returns to More. Touch: rows still show no quick actions on touch screens (there is no hover); the reader's toolbar remains the touch route to every action. | `05`–`08`; `hoverShift`, `starClick`, `markReadClick`, `moreMenu*` |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass, 0 problems |
| `npm run check` | Pass, 0 errors, 10 warnings (the same 10 as before Phase 01) |
| `npm test` (Node 26) | 2,311 of 2,320 pass. The 9 failures are the known Node 26 storage issue in `RecipientInput.test.ts` and `calendarNotify.test.ts`, the same as the baseline |
| `npm test` with `--no-experimental-webstorage` | **2,320 of 2,320 pass** |
| `npm run build` | Pass |
| New tests | `preview-clean.test.ts` (16), `mail-prefs.test.ts` (4), 3 new tab-fit tests in `InboxTabs.test.ts`, 1 new density test in `settings/appearance/page.test.ts` |
| Browser | Chromium 159 (Brave, headless) on macOS. Safari not tested. 1440×900, 1280×800, 1920×1080, 390×844 phone, 200% zoom, reduced motion, light and dark. |
| Not run | Integration and end-to-end (none in the repo); Node 22/24; real touch devices |

## Visual evidence

`docs/redesign/phase-02/before/` and `after/` hold matching captures (same synthetic mailbox, open message, pane widths 224/420, viewport), plus `measurements.json`. `compare/` (out of git) has the pairs side by side. The fixture for this phase adds category keywords, five messages with messy previews (digest, preheader padding, leaked CSS, an equation, an Arabic promotion) and older filler for a 55-message Inbox.

| File | Shows |
|---|---|
| `01-dark-1440-inbox-default-density` | Default density: before Comfortable 85 px, after Standard 70 px |
| `02-dark-preview-cleaning-rows` | Raw vs cleaned previews |
| `03-dark-1440-selected-read` | Open message |
| `04-dark-density-comfortable / standard / compact` | The densities (before had two) |
| `05`, `06` | Hover actions on an unread row and on the open row |
| `07-dark-keyboard-focus-row-action` | Keyboard focus inside the row's actions |
| `08-dark-more-menu` | More, opened from the keyboard |
| `09`–`16` | Category bar at 420 px, Updates active, 320 px with More open, 200% zoom, phone, 1280 and 1920 |
| `17-light-1440-hover-actions` | Light regression with hover actions |
| `18-dark-reduced-motion` | Reduced motion |
| `19`, `20` | Arabic and mixed rows; Arabic promotion with its decorative run removed |

## Open decisions

1. **Touch access to row actions.** No swipe or long-press was added; touch users still act from the reader. A follow-up could add one (swipe needs a design decision; long-press clashes with iOS link previews).
2. **Remind me later stays a direct button**, so the toolbar has six buttons (it had five in a tabbed Inbox). Moving it into More would shorten the toolbar.
3. **The More menu is short:** Move to… (which also reaches Junk and labels) and Move to tab…. Nothing else row-level is supported yet.
4. **Profiles with no stored density** move from the old Comfortable (85 px, one line) to Standard (70 px). Anyone who explicitly chose Comfortable now gets two preview lines at 82 px.
5. **Row emphasis order** (subject, sender, preview, time, metadata) comes from the Phase 01 type roles; the sender line stays on top. Putting the subject first would be a further structural change.
6. **Divider inset with avatars hidden:** there is no avatar setting yet (Phase 06). The inset is one variable (`--row-divider-inset`) ready for it.
7. **Phone category bar:** at 390 px, with this fixture's counts, it uses More. Without counts all four would fit.

## Changed paths

```
src/lib/utils/preview-clean.ts (+ .test.ts)    new: preview cleaning
src/lib/components/ActionMenu.svelte           new: shared accessible menu (first use of surface-raised)
src/lib/components/EmailListItem.svelte        row states as data attributes, star, cleaned preview, spacing
src/lib/components/EmailRowActions.svelte      Star and More, row-coloured toolbar, Move to… and Move to tab… in More
src/lib/components/InboxTabs.svelte (+ test)   text tabs, fit detection, More menu
src/lib/mail-prefs.ts (+ .test.ts)             densities and the Standard default
src/routes/api/preferences/density/+server.ts  accepts standard
src/routes/(app)/+layout.server.ts, settings/+layout.server.ts   parse density
src/routes/(app)/+layout.svelte                density-* class on the shell
src/routes/(app)/settings/appearance/+page.svelte (+ test)   three-way density control and preview
src/routes/layout.css                          row grounds, inset divider, density heights
```

## Rollback

Revert this phase's commit ("Redesign phase 02: inbox rows and categories"). Stored preferences need nothing: Comfortable and Compact are stored exactly as before. If anyone saved Standard, the old code would draw it as Comfortable (anything but `compact` was Comfortable there), and its Appearance control would show neither option selected until one is picked. Nothing breaks. No migrations, server jobs or new permissions.
