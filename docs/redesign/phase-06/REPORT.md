# Zajel redesign — Phase 06 handoff: Appearance and personalization

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 06, review §12. Starting revision `4b38f19` (Phase 05). Committed locally on branch `phase-06-appearance`, stacked on Phase 05. Nothing pushed, merged or deployed.

## Result

**Ready for review.** Every option in the review's table is in and responds in the app: theme (System, Light, Dark), seven accents, three densities with 0–3 preview lines, reading pane Right, Bottom or Hidden with independent width resets, sender pictures, sender logos and separators, text size, and motion. There is also a live sample built from the real list rows, and a reset that touches Appearance only. Midnight and Graphite themes are deferred, as the review asks; Graphite is offered as an accent.

## Preference compatibility

| Choice | Stored key | Values | No stored value means | Previous profiles |
|---|---|---|---|---|
| Theme | `theme` (existing; also the `theme` cookie) | `system` (new), `light`, `dark` | Dark, as before | Kept |
| Accent | `accent` (new) | `blue`, `indigo`, `violet`, `teal`, `emerald`, `orange`, `graphite` | Zajel Blue | — |
| Density | `density` (existing) | `comfortable`, `standard`, `compact` | Standard (Phase 02) | Kept |
| Preview lines | `preview_lines` (new) | `0`–`3`; absent = follow density | Follow density | — |
| Reading pane | `reading_pane` (existing) + `pane_position` (new) | `off` = Hidden; `on` = Right, or Bottom when `pane_position` is `bottom` | Right | `on` → Right, `off` → Hidden |
| Sender pictures | `show_avatars` (new) | `on`, `off` | On | — |
| Sender logos | `external_logos` (new) | `on`, `off` | On | — |
| Separators | `row_separators` (new) | `on`, `off` | On | — |
| Text size | `text_size` (new) | `small`, `default`, `large` | Default | — |
| Motion | `motion` (new) | `full`, `reduced`, `off` | Full (the system's Reduce limits it) | — |
| Column widths | cookies of this browser (existing: `pane_sidebar_width`, `pane_list_width`; new: `pane_list_height`) | px | 224 / 420 / 320 | Kept |

A missing value is kept apart from a chosen one (`readAppearance().chosen`), so a later change of default won't override a choice. All the new keys are in the export, import and full reset lists. Accent, text size and motion are also mirrored in a small `look` cookie, which the inline script in `app.html` reads, so the first paint is right before any script loads, just as the `theme` cookie already worked. The list's pane toggle still only switches the pane on and off, so it never forgets Bottom.

## User-visible changes

- **Theme:** System, Light, Dark. System follows the device as it changes, with no reload, and the first paint follows it too.
- **Accent:** Zajel Blue, Indigo, Violet, Teal, Emerald, Orange, Graphite. Each accent's colours were solved for contrast rather than picked by eye, and each has its own selected-row ground (see the measurements below).
- **Density and preview lines:** Comfortable, Standard, Compact. Preview lines are Automatic (follow the density), None, 1, 2 or 3; an explicit choice overrides the density. Rows keep their density's padding and grow with the lines and the text size, so nothing clips.
- **Reading pane:** Right (as before), **Bottom** (new: the list on top, with a draggable and keyboard-resizable divider, Up/Down and Home/End, and the pane kept at least 240 px tall), or Hidden. Folder-column, list-width and list-height widths each have their own reset, which applies straight away.
- **Sender display:** sender pictures on or off (off: no avatar column, and the divider starts at the text); **logos from other servers** on or off (off: initials only, the browser makes no avatar requests, the list warms up no logos, and the server's `/api/avatar` and its prefetch refuse to look anything up); lines between messages on or off.
- **Text and motion:** Small, Default or Large text (the whole interface, since everything is in rem). Motion is Full, Reduced (colour fades only, nothing that travels or scales) or Off; the device asking for less motion limits Full to Reduced.
- **Preview:** beside the form (below it on narrow screens), the real message-row component draws four made-up messages, one of them Arabic and one open, in the choices as they are made, before Save. It is inert: nothing in it takes focus or a click, nothing is opened or marked read, and it never asks for a logo. The choices also preview on the app itself, as theme and density already did, and Discard takes them back.
- **Reset appearance:** after a confirmation that says what stays, every Appearance choice and the column widths return to their defaults. Signatures, rules, accounts and all other settings are untouched.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Change theme, accent, density and pane; compare the sample with the real layout using test data | **Pass.** Teal, Comfortable, 2 lines and Bottom in the form: the sample showed teal, 2 lines and 82 px rows with the pane below. After Save the inbox showed the same: teal, 2 lines, 82 px rows, Bottom divider present. | `14`, `15`; `sampleState`, `realState` |
| Reload the previous profile, then test a new profile and an OS theme change | **Pass.** A previous profile (light, compact, pane off) opened as Light, Compact, Hidden, and the inbox drew light and compact with no pane. With nothing stored: Dark, Zajel Blue, Standard, Automatic, Right, Default, Full. On System, switching the OS to light turned the app light live, and back to dark returned it; a reload under an OS light setting painted light first. | `04`, `05`, `06`; `previousProfile`, `newProfile`, `systemTheme`; `appearance.test.ts` |
| Compact with three lines and large text has no clipped rows | **Pass.** 18 px root text, rows grew to 110 px, 3 preview lines in every row, 0 clipped rows, 0 clipped sender lines. Before: compact showed no preview at all, and there was no text-size setting. | `08`; `compactThreeLarge` |
| A hidden pane and narrow screens still allow reading and composing | **Pass.** Hidden: a message opens on its own page (`/email/e09`) and New message opens the composer (Floating). Phone: the Appearance page stacks the preview under the form. 200% zoom: no horizontal overflow. | `10`, `11`, `17`–`19` |
| Resetting appearance leaves signatures, rules and accounts intact | **Pass.** The signature count (1) and rule count (0) were the same before and after, and every choice was back to its default. | `16`; `beforeReset`, `afterReset`, `afterResetChoices` |
| Logo requests are absent when disabled | **Pass.** Logos off: 0 requests to `/api/avatar` on an inbox load. On: 29. Pictures off: 0. Before this phase there was no setting, and the same inbox made 40. The server also refuses: `/api/avatar` returns 204 without looking anything up (unit-tested), and its prefetch queues nothing. | `12`, `13`; `logoRequests*` |
| Show a light and a dark preview, a narrow stacked layout and a previous-profile migration test | **Shown.** | `01`, `03`, `07-accent-*-light/dark`, `18`; migration tests in `appearance.test.ts` and `settings/appearance/page.test.ts` |

**Accents measured on the page** (dark | light): white on fill 5.56–5.70 | 5.18–5.70; white on hover 4.76–4.87; accent text on the list 8.20–8.36 | 5.18–5.70; focus ring on the selected row 5.91–6.52 | 4.65–5.12; unread marker on the list 4.77–4.85 | 5.18–5.70, and on the selected row 3.45–3.72 | 4.65–5.12; muted text on the selected row 5.14–5.58 in dark. In light the selected row keeps light mode's own #eff2f5, where muted text is 4.07, the same pre-existing pair reported in Phase 01. Full figures in `measurements.json › accents`.

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,373 of 2,382 pass; the 9 failures are the known Node 26 storage issue |
| `npm test` with `--no-experimental-webstorage` | **2,382 of 2,382 pass** |
| `npm run build` | Pass |
| New tests | `appearance.test.ts` (8: new and previous profiles, pane mapping, System and the new keys, junk values, zero lines, the look cookie, motion limiting), `theme-scopes.test.ts` (the preview's dark scope equals the dark theme token for token), avatar endpoint (nothing looked up when logos are off), backup summary (the new keys covered), and 9 new Appearance page tests (previous profile, System, finer choices in one request, live preview and Discard, the inert sample asking for no logo, reset and cancel) |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. OS theme and reduced motion emulated through the browser's media emulation. |

## Visual evidence

`docs/redesign/phase-06/before/` and `after/` with `measurements.json`; `compare/` (out of git) pairs them.

| File | Shows |
|---|---|
| `01`–`03` | The Appearance page, dark and light (before: Theme, Density, Reading pane only) |
| `04`, `05` | A previous profile in Appearance and in the inbox |
| `06` | System theme after the OS switched to light |
| `07-accent-*-dark/light` | Each accent on the inbox: open row, unread markers, focus ring |
| `08` | Compact, 3 lines, large text |
| `09` | Bottom reading pane |
| `10`, `11` | Hidden pane: reading and composing |
| `12`, `13` | Logos off (initials); pictures and separators off |
| `14`, `15` | The sample and the real layout with the same choices |
| `16` | After Reset appearance |
| `17`–`19` | Phone (top, preview stacked) and 200% zoom |

## Open decisions

1. **The reader in the sample is a lightweight stand-in**, while the rows are the real component. The real reader marks messages read on a timer and loads message content, so drawing it would break the rule that a preview never changes read state.
2. **Light mode's selected row stays neutral grey** (#eff2f5) for every accent, as the brief says light keeps its own values. Muted text there is 4.07:1, a pre-existing pair; a tinted light selection per accent would fix it.
3. **New stored keys:** `accent`, `preview_lines`, `pane_position`, `show_avatars`, `external_logos`, `row_separators`, `text_size` and `motion`, plus the `look` render-hint cookie. They are what this phase asks for and are listed in export, import and reset.
4. **Text size scales the whole interface** (the root size), not just mail text, because every size is in rem.
5. **Motion settings** cover CSS transitions and animations, and the app's own motion check (`prefersReducedMotion`). Phase 11 sets the timing for each interaction.

## Changed paths

```
src/lib/appearance.ts (+ test)                   new: every choice, its key, its default, chosen vs missing
src/lib/appearance-sample.ts                     new: the preview's made-up mail
src/lib/stores/appearance.ts                     new: logos on/off for every avatar
src/routes/api/preferences/appearance/+server.ts, reset/+server.ts   new: finer choices; Appearance-only reset
src/routes/api/preferences/theme/+server.ts      accepts system
src/lib/server/preferences.ts                    look cookie; logos check
src/routes/api/avatar/+server.ts, prefetch/+server.ts (+ test)   no lookups when logos are off
src/lib/preference-keys.ts, src/lib/settings/backup-summary.ts   the new keys
src/routes/(app)/+layout.server.ts, settings/+layout.server.ts   appearance in the page data
src/routes/(app)/+layout.svelte, src/app.html, src/lib/theme.ts, src/lib/transitions.ts   applying theme, accent, text size, motion
src/routes/layout.css (+ theme-scopes.test.ts)   accents, text size, motion, preview lines, avatars and separators off, theme scopes
src/lib/stores/paneWidths.ts                     list height; vertical drag
src/lib/components/EmailList.svelte              Bottom reading pane; no logo warm-up when off
src/lib/components/EmailListItem.svelte, SenderAvatar.svelte   pictures and logos settings
src/lib/components/settings/WithPreview.svelte   a preview width
src/routes/(app)/settings/appearance/+page.svelte (+ test), settings/layout.test.ts   the page
```

## Rollback

Revert this phase's commit ("Redesign phase 06: appearance and personalization"). Older code ignores the new keys and the `look` cookie. A stored `theme: system` would be drawn as Dark (old code treats anything but `light` as dark), and Bottom falls back to Right, because `reading_pane` stays `on`. Nothing breaks, and no one's choices are deleted. No migrations, jobs or permissions.
