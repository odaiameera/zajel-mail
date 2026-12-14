# Zajel redesign — Phase 05 handoff: Settings structure and previews

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 05, review §11. Starting revision `8a27528` (Phase 04). Committed locally on branch `phase-05-settings-structure`, stacked on Phase 04. Nothing pushed, merged or deployed.

## Result

**Ready for review.** All 11 settings destinations keep their addresses and saved state. The menu now has the four named groups and an Automations entry. Search finds old and new names. The two assigned previews are built: the composer example and the backup contents.

## Route map, before and after

| Destination | Address (unchanged) | Before: menu cluster | After: group |
|---|---|---|---|
| Accounts | `/settings/accounts` | 1 (unlabelled) | Personal |
| Appearance | `/settings/appearance` | 2 | Personal |
| Messages & composer | `/settings/messages` | 2 | Personal |
| Notifications | `/settings/notifications` | 2 | Personal |
| Calendar | `/settings/calendar` | 2 | **Organization** (moved) |
| Folders & labels | `/settings/folders-labels` | 3 | Organization |
| Inbox tabs | `/settings/inbox-tabs` | 3 | Organization |
| Assistant | `/settings/assistant` | 3 | Intelligence |
| **Automations** (new entry) | `/settings/automations` → `/settings/assistant#jobs` | not in the menu | Intelligence |
| Connectors | `/settings/connectors` | 3 | Intelligence |
| Security | `/settings/security` | 4 | Privacy & data |
| Backup & reset | `/settings/backup` | 4 | Privacy & data |

Automations is a way into the Scheduled jobs section of Assistant, not a second copy of it. The menu marks Automations while that section is what was asked for, and Assistant otherwise. Its own address redirects there, so a link or bookmark works.

## User-visible changes

- **Settings menu:** four labelled groups (Personal, Organization, Intelligence, Privacy & data) in the order Tab takes them. Entries use the sidebar's type roles (14/450, selected 14/550 on the selected colour). The phone's settings list has the same groups.
- **Search settings** is a filled field inside the menu column, so it reads as part of Settings rather than the mail search in the header (which stays). It finds old names as well as new ones and says so: "conversation view" finds "Group related emails into a single conversation · was 'Conversation view'"; "trash" finds "Empty Deleted Items"; "two-factor" finds "Authenticator app"; "filters" finds "Rules"; "scheduled jobs" finds "Scheduled jobs — Automations".
- **Typography:** page titles 28/600, section headings 17/600 in primary text (they were 13 px muted labels), setting labels 14/500, descriptions 13/400 and free to wrap. Controls keep their place at the right edge.
- **Previews,** in a column beside the form when there is room and below it when there isn't:
  - **Messages & composer → Composer:** a made-up message (Mira Sato, "Notes from Friday") drawn in the chosen composer font and size, with the Undo send and autosave choices. It follows changes as they are made, before Save, and sends nothing.
  - **Backup & reset → Backup:** what a backup file holds, grouped (Appearance, Reading and lists, Composer, Deleted mail, Notifications, Calendar, Out of office, Sidebar), built from the export's own key list, plus what it leaves out. This replaces the folded list that used to sit under the Backup section. Four of those descriptions were updated to today's names (conversations, mark as read, deleted mail).

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Every original settings link works on direct load and via Back | **Pass.** All 11 load directly with their own title and the right menu entry marked. Messages → Backup → Back returns to Messages, still marked. `/settings/automations` lands on Assistant with Scheduled jobs in view (before: 404). | `measurements.json › routes, back, automationsDirect`; `19` |
| Search finds old and new names, including Scheduled jobs | **Pass.** 9 queries tried; each finds its setting, with the old name shown when that was the match. | `02`, `03`; `search` |
| Tab order follows the visible groups | **Pass.** Accounts, Appearance, Messages & composer, Notifications │ Folders & labels, Inbox tabs, Calendar │ Assistant, Automations, Connectors │ Security, Backup & reset. | `tabOrder` |
| Controls wrap cleanly at 200% zoom | **Pass.** No horizontal overflow at 720 CSS px. | `15`; `zoomOverflow` |
| The preview never obscures a save action or takes focus from the form | **Pass.** With a change pending at 200% zoom the Save button was in view and on top. The previews contain nothing focusable (0 focusable elements, also asserted in the backup test). | `16`; `saveBarVisible`, `preview.focusables` |
| Opening a preview doesn't export, import or reset anything | **Pass.** Changing the font updated the example with 0 requests to the app's API. The backup summary is static text from the key list. | `09`; `previewRequests` |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,355 of 2,364 pass; the 9 failures are the known Node 26 storage issue |
| `npm test` with `--no-experimental-webstorage` | **2,364 of 2,364 pass** |
| `npm run build` | Pass |
| New or changed tests | `settings-nav.test.ts` (groups, Automations deep link with no second copy, one entry marked at a time, old-name search, Scheduled jobs), `backup-summary.test.ts` (every exported key listed exactly once), backup page test (the preview holds every exported preference and nothing focusable) |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. 1440×900, 1280×800, 1920×1080, 390×844, 200% zoom, light. |

**Capture note:** in this headless browser, loading half a dozen settings pages in a row in one session made the next one stall (the in-app browser loaded the same sequence fine), so the route checks run in fresh sessions. Unrelated: resetting the synthetic mailbox before every page load sets off a burst of server work, so the settings captures no longer reset it.

## Visual evidence

`docs/redesign/phase-05/before/` and `after/` with `measurements.json`; `compare/` (out of git) pairs them.

| File | Shows |
|---|---|
| `01-dark-settings-nav` | The menu: before unlabelled clusters, after four groups |
| `02`, `03` | Search for "scheduled jobs" and for an old name |
| `04`–`08` | Messages & composer, Backup & reset, Assistant, Appearance, the Composer section |
| `09` | The composer example after picking Georgia, unsaved |
| `10`–`12` | Phone: settings list, Messages, Backup with its summary below the form |
| `13`, `14` | 1280 and 1920 |
| `15`, `16` | 200% zoom, and with the Save bar showing |
| `17`, `18` | Light |
| `19` | `/settings/automations` (before 404, after Scheduled jobs) |

## Open decisions

1. **Section headings are now 17/600 in primary text**, as the Phase 01 roles specify. Settings pages read heavier than the quiet 13 px labels they had.
2. **Automations as a deep link.** It points at Scheduled jobs inside Assistant. A page of its own would mean moving that section, which the review allows later.
3. **The backup summary lists the export's own descriptions.** They are accurate but terse ("Composer font size", "Draft auto-save interval, seconds"). Friendlier wording would mean changing the shared list the server also uses, or keeping a second set of words.
4. **Later previews** (sample inbox, notification example, rule explanation, sorting example, assistant suggestions, protection summary) are left to their phases, as assigned.

## Changed paths

```
src/lib/config/settings-nav.ts (+ test)                 groups, Automations, aliases, current-entry rule
src/routes/(app)/settings/+layout.svelte                grouped menu, local search field, old-name hints, room for previews
src/routes/(app)/settings/+page.svelte                  grouped phone list
src/routes/(app)/settings/automations/+page.ts          new: the Automations address
src/lib/components/settings/WithPreview.svelte          new: form-with-preview layout
src/lib/settings/backup-summary.ts (+ test)             new: backup contents from the export list
src/routes/(app)/settings/backup/+page.svelte (+ test)  backup summary preview
src/routes/(app)/settings/messages/ComposerSection.svelte   composer example preview
src/lib/components/settings/PageHeader.svelte, Section.svelte, SettingRow.svelte   type roles
src/lib/preference-keys.ts                              four descriptions in today's words
```

## Rollback

Revert this phase's commit ("Redesign phase 05: settings structure and previews"). No stored values, keys or routes were removed. The only new route is `/settings/automations`, which goes away with the revert. No migrations, jobs or permissions.
