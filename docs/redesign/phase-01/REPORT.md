# Zajel redesign — Phase 01 handoff: Visual foundation

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 01, review §§1, 2, 3, 21, 23: dark palette through semantic tokens, the type roles, the spacing/radius/elevation scale, and their first use on the shell, sidebar, message list, open row and reader. Committed locally on branch `phase-01-visual-foundation`, cut from `main` at `a71c624`. Nothing was pushed, merged or deployed.

## Result

Done, with open decisions listed below. In dark mode every text pair now measures at least 4.5:1 in every row state, and focus rings and the unread marker measure at least 3:1. Marking a message read no longer moves anything in the row (the name used to jump 16 px). Light mode keeps its palette. Lint, type check and build pass. Unit tests match the baseline exactly (the same 9 failures, caused by Node 26, not the code), and all 2,296 pass once Node 26's built-in storage is switched off.

## User-visible changes

- **New dark palette** on the shell (#080B10), sidebar (#0B0F16), message list (#10151E) and reader (#111720), with new text, border, accent, success and danger values. Because these are semantic tokens, Calendar, Contacts, Settings and menus pick up the new colours too, without layout changes.
- **The open message's row is blue (#182B46)**, so it can't be mistaken for the row under the pointer; before, open and hover were the same grey. Hover no longer tints a row that is open or checked, so it can't hide either state.
- **Read subjects are full-brightness text** at weight 500 (before: dim grey at 400, 6.0:1 when open). Unread subjects are 650.
- **Unread marker:** a 6 px dot in the row's leading gutter, outside the text column. Reading a message changes the dot and subject weight only.
- **Senders** are 13 px / 500, secondary colour, primary colour when unread. In a thread, participants with unread messages are brighter instead of bold.
- **Keyboard focus** on a row is a full 2 px ring inside the row (#77B2FF, 8.4:1). Before, the list clipped the outside ring's sides, leaving two thin lines between rows.
- **Arabic text** in sender, subject and preview takes its own direction (`dir="auto"`). A long Arabic subject now shows its beginning and truncates at its end; before, it showed the end and cut off the start. The mixed subject "تأكيد الحجز — Flight 204" reads right to left, starting with the Arabic.
- **Sidebar:** items are 14 px / 450 in secondary colour; the selected folder is 14 px / 550 accent text on #182B46. Section headings are 11 px / 600, sentence case ("Folders", not "FOLDERS").
- **Font:** the platform's interface font first (San Francisco on Apple devices), then Inter, Segoe UI and Cairo for Arabic. All are system or bundled fonts; nothing new is fetched. The "zajel." wordmark in the app stays Inter. The composer font and message bodies are unchanged.
- **Buttons and fills:** the accent fill is #2563C7 (white text 5.7:1), and its hover is #2D6FDA (4.8:1). The old hover was 3.4:1.
- **Browser bar colour** (`theme-color`, PWA manifest) follows the new shell colour #080B10.

## Baseline (1A)

| Area | Path |
|---|---|
| Theme entry point and tokens | `src/routes/layout.css` (`@theme` = dark default, `html.light` = light) |
| Theme switch | `src/lib/theme.ts`, bootstrap in `src/app.html`, setting in `src/routes/(app)/settings/appearance/+page.svelte` |
| App shell | `src/routes/(app)/+layout.svelte` |
| Inbox row | `src/lib/components/EmailListItem.svelte` (row actions: `EmailRowActions.svelte`) |
| List, separator, reader pane | `src/lib/components/EmailList.svelte` |
| Sidebar | `src/lib/components/Sidebar.svelte` |
| Reader | `src/lib/components/EmailDetail.svelte`, `ConversationView.svelte` |
| Shared controls | `.btn`, `.btn-primary`, focus rule, select arrow in `layout.css` |
| Closest tests | `EmailList.test.ts`, `src/lib/theme.test.ts`, `settings/appearance/page.test.ts`. There is no visual-regression, integration or end-to-end suite, and no synthetic mailbox fixture. |

Commands: `npm run lint`, `npm run check`, `npm test`, `npm run build` (the same as CI).

**Widths and loading (1440×900):** sidebar 224 px, list 420 px, reader 743 px. The list's minimum is 280, its maximum 900, and the reader keeps at least 360 (`src/lib/stores/paneWidths.ts`); these limits are unchanged. Below the desktop breakpoint the sidebar becomes a drawer and the list fills the width (390 px on a phone; 720 px at 200% zoom). The list renders with the page, with no skeleton. The reader loads on click. An opened message is marked read after 1 s, which is why the "selected unread" capture is taken at 420 ms.

**Token map (spec → code):**

| Spec role | Token | Dark (was → now) | Light (unchanged) |
|---|---|---|---|
| background | `--color-surface` | #010409 → #080B10 | #f6f8fa |
| sidebar | `--color-sidebar` (new) | — → #0B0F16 | #f6f8fa |
| surface (list) | `--color-bg` | #0d1117 → #10151E | #ffffff |
| reading-pane | `--color-reading-pane` (new) | — → #111720 | #ffffff |
| surface-raised | `--color-surface-raised` (new, not yet used) | — → #141B25 | #ffffff |
| surface-hover | `--color-surface-hover` | #151b23 → #192230 | #eff2f5 |
| surface-selected | `--color-surface-selected` (new); `--color-sidebar-selected` (new) | — → #182B46 | #eff2f5; accent 10% |
| border-default | `--color-border` | #3d444db3 → #FFFFFF17 | #d1d9e0b3 |
| border-subtle | `--color-border-subtle` (new) | — → #FFFFFF0D | #d1d9e0b3 |
| text-primary / secondary / muted | `--color-text`, `-secondary`, `-tertiary` | #f0f6fc / #9198a1 / #7d8590 → #E5EAF2 / #BDC7D4 / #96A3B6 | unchanged |
| accent fill (white text) | `--color-accent`, `-hover` | #1f6feb / #388bfd → #2563C7 / #2D6FDA | #0969da / #0550ae |
| accent-text | `--color-accent-fg`, `-hover` | #4493f8 / #58a6ff → #77B2FF / #9CC8FF | #0969da / #0550ae |
| accent-primary (unread marker) | `--color-unread` | #4493f8 → #397FF0 | #0969da |
| focus | `--color-focus` (new) | was accent #1f6feb → #77B2FF | #0969da |
| success / danger | `--color-success`, `--color-danger` | #3fb950 / #f85149 → #45C995 / #F07178 | unchanged |

## Acceptance

| Criterion | Result | Evidence |
|---|---|---|
| Read subject clearly readable | **Pass.** #E5EAF2 at 500: 15.2:1 on the list, 11.9:1 when open (was #9198A1 at 400, 6.0:1). | 02, 03b |
| Unread identifiable when selected, hovered or focused | **Pass.** The dot and 650 weight stay in every state. Dot contrast: 3.75 open, 4.13 hover, 4.79 resting. | 03b, 04a, 05 |
| Marking read doesn't shift text | **Pass.** Measured shift: sender 0 px (was −16), subject 0, preview 0, time 0, row height 0. | 06a → 06b, `measurements.json` › `markRead` |
| At 420 px, long and mixed subjects truncate cleanly, timestamps aligned, panes resizable | **Pass, with one limitation.** Long Latin and Arabic subjects end in an ellipsis at their own end. The mixed subject fits. Every timestamp's right edge is at 617 px. The list separator resizes by keyboard (420 → 449). Limitation: a preview that starts in Arabic and continues in English loses the start of the English part when it overflows (browser bidi truncation). | 01, 02, 12 |
| Light mode, densities, actions, keyboard navigation and settings still work | **Pass.** Light palette unchanged. Theme saved to Light and back through Settings, persisting across reloads with the browser bar following. Compact rows still 57 px, comfortable 85 px. Tab reaches rows with a visible ring. Escape closes the phone drawer. Hover actions still appear (not clicked; their code is untouched). | 07a, 07b, 08, 11b |
| No new layout, buttons, backend calls or preferences | **Pass.** The diff changes classes, CSS tokens and one colour constant. No script logic, requests, settings or migrations were added. | `git diff` |

## Contrast (composited as drawn, measured in Chromium)

**Dark, after** (before in brackets):

| Pair | Resting | Hover | Open row |
|---|---|---|---|
| Unread subject 14/650 #E5EAF2 | 15.22 | 13.11 | 11.90 |
| Read subject 14/500 #E5EAF2 | 15.22 | 13.24 ¹ | 11.90 (6.03) |
| Read sender 13/500 #BDC7D4 | 10.70 ¹ | 9.36 ¹ | 8.33 (6.03) |
| Preview and timestamp 12/400 #96A3B6 | 7.15 (5.08) | 6.15 (4.67) | 5.58 (4.67) |
| Unread dot #397FF0, needs 3:1 | 4.79 (6.14) | 4.13 | 3.75 (5.65) |
| Focus ring #77B2FF, needs 3:1 | 8.37 (4.11, sides clipped) | — | 6.55 (3.77) |

| Other pairs (dark) | Ratio |
|---|---|
| White on accent fill #2563C7 | 5.71 (4.68) |
| White on accent hover #2D6FDA | 4.83 (**3.38, failed before**) |
| Accent text #77B2FF on list | 8.38 |
| Sidebar idle item 14/450 | 11.19 |
| Sidebar selected item 14/550 on #182B46 | 6.55 |
| Sidebar heading 11/600 | 7.50 |
| Sidebar unread badge | 5.76 |
| Danger / success on list | 6.46 / 8.78 |
| Focus ring on reading pane | 8.20 |
| Borders: default 1.27, subtle ≈1.13 | Decorative only; no state relies on them |

¹ Computed from the token values rather than measured in the page.

**Light, after** (palette unchanged):

| Pair | Ratio |
|---|---|
| Subjects on white | 15.94 |
| Read subject on open row (now primary; was secondary 7.89) | 14.18 |
| Preview on white | 4.57 |
| Unread dot on white | 5.18 |
| Focus ring #0969DA on white | 5.18 ¹ |
| Sidebar idle item | 8.38 |
| ⚠ Preview and timestamp on open or hovered row | 4.07 (pre-existing: 4.08 before) |
| ⚠ Sidebar selected item | 4.20 (pre-existing) |
| ⚠ Sidebar section heading | 4.33 (pre-existing: 4.34) |
| ⚠ Sidebar unread badge | 3.48 (pre-existing) |

The four ⚠ light pairs were below 4.5:1 before this phase. They are unchanged because the brief keeps light mode's own values; see the open decisions.

## Type roles (1C)

Defined as utilities in `layout.css`, in rem so they follow the reader's text size.

| Role | Utility | Size / weight | Used in Phase 01 |
|---|---|---|---|
| Page heading | `type-page-heading` | 28 / 600 | defined only |
| Section heading | `type-section-heading` | 17 / 600 | defined only |
| Sidebar item | `type-sidebar-item` | 14 / 450 | sidebar |
| Selected sidebar item | `type-sidebar-item-selected` | 14 / 550 | sidebar |
| Sender | `type-sender` | 13 / 500 | rows |
| Read subject | `type-subject` | 14 / 500 | rows |
| Unread subject | `type-subject-unread` | 14 / 650 | rows |
| Preview | `type-preview` | 12 / 400 | rows |
| Timestamp | `type-timestamp` | 12 / 400, tabular | rows |
| Settings label / description | `type-settings-label`, `-description` | 14/500, 13/400 | defined only |
| Button | `type-button` | 14 / 550 | defined only |
| Category heading | `type-category-heading` | 11 / 600, sentence case | sidebar sections |

Measured on macOS Chromium: Latin UI text renders in San Francisco, Arabic in Cairo, and the wordmark in Inter. Row line heights are unchanged (20 / 20 / 16 px), which keeps row heights at 85 px (57 px compact).

## Spacing, radii, elevation and component inventory (1D)

- **Spacing:** no new tokens needed. Tailwind's 4 px steps already give 4, 8, 12, 16, 20, 24, 32, 40 and 48.
- **Radii:** `--radius-control` 6, `--radius-button` 8, `--radius-menu` 12, `--radius-workspace` 16, `--radius-dialog` 18. Defined; no existing corner was moved. Avatars are already circular.
- **Elevation:** base, content and hover are told apart by colour. `--shadow-floating` and `--shadow-modal` are defined for the floating levels.

| Component | Phase 01 | Gap |
|---|---|---|
| Shell chrome, header, rail | New palette | — |
| Sidebar and phone drawer | Palette and type roles | Collapsed rail icons use the new states; no type change needed |
| Message list and rows | Palette, type roles, unread dot, focus ring, bidi | Checked rows still use a 2 px left border that nudges content (structural, Phase 2) |
| Reading pane | Own ground; conversation header and cards follow it | Full-page reader (pane off, phone) stays on the list colour; reader typography not migrated |
| Buttons (`.btn`, `.btn-primary`) | New accent fill and hover via tokens | `type-button` and `--radius-button` not applied |
| Menus, popovers, dialogs (14 files) | Pick up the new colours via tokens | Still drawn on the chrome colour (#080B10), darker than content; should move to `surface-raised` with `--shadow-floating` |
| Inputs and selects | Dark select arrow follows the new muted text | Radii not migrated |
| Composer | Unchanged by design (keeps its own font) | Floating composer surface not migrated |
| Settings, Calendar, Contacts | Pick up the new colours via tokens | Type roles not applied |

## Tests

**Passed**
- `npm run lint`: 0 errors (same as baseline).
- `npm run check`: 0 errors, 10 warnings (the same 10 as baseline).
- `npm test`: 2,287 of 2,296 pass under Node 26, identical to baseline. With `NODE_OPTIONS=--no-experimental-webstorage`: **2,296 of 2,296 pass** (228 files).
- `npm run build`: succeeds.
- Browser checks in the sandbox: theme switch through Settings (save, persist, restore), Escape on the phone drawer, keyboard pane resize, compact density, Tab focus, mark-read measurement.

**Failed (pre-existing, environmental)**
- 9 tests in `RecipientInput.test.ts` (5) and `calendarNotify.test.ts` (4). Node 26's built-in `localStorage` shadows jsdom's. They fail identically before the change and pass with the flag above.

**Blocked**
- **Safari/WebKit:** not tested. Driving Safari needs its "Allow Remote Automation" setting, which I didn't change. Engine tested: Chromium 159 (Brave, headless) on macOS.
- **Node 22 / 24 (CI's versions):** not installed locally. Ran on Node 26 with the engine check bypassed for the install only (`npm ci --engine-strict=false`). CI will run the real versions.

**Not run**
- Integration and end-to-end tests: the repository has none.
- Windows and Linux font fallback (Segoe UI / Inter), real phones, screen readers.

## Visual evidence

In `docs/redesign/phase-01/`: `before/` and `after/` hold the same 19 captures each, plus `measurements.json` (every number above). `compare/` holds each pair side by side. All data is synthetic (fictional names, `.example`/`.test` domains).

| File | Shows |
|---|---|
| `01-dark-1440-no-selection` | Folder, nothing open, 1440×900 |
| `02-dark-1440-selected-read` | Read message open |
| `03-…selected-unread`, `03b-…closeup` | Unread message open, before mark-read |
| `04a-dark-hover-unread-row`, `04b-…hover-selected-row` | Hover on unread and on open rows |
| `05-dark-keyboard-focus-unread-row`, `05b-…selected-row` | Keyboard focus example |
| `06a-dark-row-unread` → `06b-…after-mark-read` | Mark-read without movement |
| `07a-light-1440-no-selection`, `07b-light-1440-selected-read` | Light regression |
| `08-dark-1440-compact-density` | Compact density |
| `09-dark-1280-selected` | 1280×800 |
| `10-dark-200pct-zoom` | 200% zoom (720×450 CSS px at 2×) |
| `11-dark-phone-390`, `11b-light-phone-390` | 390×844 phone |
| `12-dark-1920-selected-mixed-language` | Wide desktop, "تأكيد الحجز — Flight 204" open |
| `13-dark-1440-reduced-motion` | Reduced motion (no motion added this phase) |

## Open decisions

1. **Wordmark font.** "zajel." inside the app is pinned to Inter (`font-wordmark`). The sign-in, setup, re-authentication and OAuth-consent pages now follow the system font. Inter everywhere is four one-word edits; system font everywhere means removing the pin.
2. **Values beyond the spec.** Accent hover #2D6FDA, accent-text hover #9CC8FF, focus = accent-text #77B2FF. The unread dot uses accent-primary #397FF0. Selected folder and open row share #182B46.
3. **Pre-existing light-mode contrast** (four ⚠ pairs above): fix now or in a later phase?
4. **Menus and popovers** still sit on the chrome colour rather than surface-raised #141B25 (14 files). Which phase owns them?
5. **Full-page reader** (pane off, phones) stays #10151E rather than the reading-pane #111720. The difference is 1.02:1.
6. **Hover on open and checked rows** no longer tints, so it can't hide them. Confirm, or ask for a separate selected-hover value.
7. **Mixed-direction previews:** Arabic-first previews that run into English lose the start of the English part when cut off. Better truncation would need structural row work (Phase 2).

## Changed paths

```
src/routes/layout.css                              tokens, type roles, radii/elevation, focus, select arrow
src/lib/components/EmailListItem.svelte            row states, unread dot, type roles, dir="auto"
src/lib/components/Sidebar.svelte                  sidebar ground, item states, headings, wordmark
src/lib/components/EmailList.svelte                reading-pane ground
src/routes/(app)/+layout.svelte                    drawer/app-panel ground, wordmark, comment
src/app.html, src/lib/theme.ts                     browser bar colour #080b10
static/manifest.webmanifest                        PWA theme/background colour
src/routes/(app)/settings/appearance/+page.svelte  dark theme swatch chrome colour
src/lib/theme.test.ts, settings/appearance/page.test.ts   expected bar colour
```

11 files, +260 / −124, plus this report and its `before/` and `after/` captures. The side-by-side copies in `compare/` stay on disk but out of git (listed in the clone's own `.git/info/exclude`), to keep the commit small.

## Rollback

Nothing persistent changed: no migrations, no stored preferences, no new settings. The theme cookie and saved-preference keys are untouched, so each user's light or dark choice survives a rollback. To undo this phase, revert its commit (the one titled "Redesign phase 01: visual foundation"):

```bash
git revert <phase-01-commit>
```

Later phases build on this one, so revert them first, newest first. Installed PWAs pick up the manifest colour on their next update.

## Review environment (not part of the change)

The captures came from an offline sandbox: an in-memory JMAP mock on 127.0.0.1 (sending always refused), a scratch database, and DNS restricted to localhost for both the dev server and the capture browser. No real mail, accounts or external requests were involved. Two dependency workarounds for this machine's Node 26 live in `node_modules/.zajel-review/` (ignored by git): `roosterjs`'s CommonJS facade, and `roosterjs-color-utils`' unnamed ES build. The repository doesn't change; a clean CI install on Node 22/24 doesn't need them.
