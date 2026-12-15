# Zajel redesign — Safari QA follow-up (QA-01 to QA-06)

**Owner decision:** Pending. Committed on `qa-safari-repairs` and pushed as a pull request at the owner's request. Not merged or deployed.

## Scope

The six findings of the Safari quality review of the merged redesign (`main` at `be08f67`, which is PR #113), plus one problem reported while this work was under way (push on Brave). Work is on branch `qa-safari-repairs`, cut from `main`.

Everything was reproduced and checked on the synthetic mailbox (`layla@zajel.test`, fictional senders on `.example` hosts) served by a local mock mail server. No real mail, no sorting calls (Jev stays off; tabs alone are on), no deliveries, no production writes.

## Result

| Item | Outcome |
|---|---|
| QA-01 Floating controls cover message content | **Fixed.** New and Ask Zajel are part of the navigation; nothing floats over the list. |
| QA-02 Unread missing from row labels | **Fixed in markup, checked in Chromium's accessibility tree.** Safari's own tree and VoiceOver speech still need a person or Safari automation (see "Not tested"). |
| QA-03 Image placeholders and tracking links in previews | **Fixed**, with a second defect found on the way (sentences losing their first words). |
| QA-04 Empty-reader prompt exposed behind the editor | **Fixed.** |
| QA-05 Five labels | **Changed**, with two notes on wording. |
| QA-06 Password-manager suggestion over the composer | **Investigated; no change made.** Not attributable to the app's markup from what can be checked here. |
| Push "couldn't be turned on" in Brave (reported during this work) | **Cause identified as most likely Brave's own setting; the message now says why.** Not reproduced on your browser. |

## How it was checked

| | Engine | Notes |
|---|---|---|
| Chromium | Brave, headless (Chromium 159), driven over the DevTools protocol | Before and after. Reads the accessibility tree. Evidence in `before/` and `after/`. |
| WebKit | A `WKWebView` test window on macOS 27.2.1 (the WebKit that Safari 27.2 uses) | Before and after. Layout, page text and attributes. Evidence in `webkit-before/` and `webkit-after/`. |
| Safari itself | Not run | Safari's "Allow remote automation" is off on this Mac, and I did not change it. |

"Before" is `main` at `be08f67`; "after" is `qa-safari-repairs`. Both used the same fixtures. Viewports: 720 × 450 (what a 1440 px window lays out as at 200% zoom), 390 × 844, 320 × 568, 900 × 700 and 1440 × 900. Dark theme, Standard density.

Two limits of the WebKit window, so its captures are read correctly: it is never the active window, so the page counts itself hidden. Animations don't advance there and sender pictures that load lazily stay blank. Neither affects the measurements below.

## QA-01 — Floating controls cover message content

**Reproduced** in both engines at all three narrow sizes. The two circles sat over the list at the top, middle and end of the scroll. Count of text pieces (sender, date, subject, preview) under a control:

| Viewport | Chromium before | Chromium after | WebKit before | WebKit after |
|---|---|---|---|---|
| 720 × 450 (200% zoom) | 3 | 0 | 3 | 0 |
| 390 × 844 | 18 | 0 | 12 | 0 |
| 320 × 568 | 17 | 0 | 13 | 0 |

Counts are summed over the three scroll positions. Before: `before/qa01-phone-390x844-end.png`, `webkit-before/qa01-phone-390x844-end.png`. After: `after/qa01-phone-390x844-end.png`, `webkit-after/qa01-phone-390x844-end.png`.

**The same defect existed at tablet widths (768–1023 px)**, where only New floated, over the reading pane. The review didn't test that width; I fixed it with the rest.

**Change.** The controls are integrated with the navigation, as the review suggested, not padded around:
- **Phones (under 768 px):** the bottom tab bar is Mail, Calendar, Contacts, Ask Zajel, Settings, then New as a filled circle at the end. Each target is 44 × 44 px; six fit at 320 px.
- **Tablets (768–1023 px):** New is at the head of the right rail, above Mail. Ask Zajel was already in the rail.
- **Desktop (1024 px and up):** unchanged. Create is in the left column and Ask Zajel in the rail.
- The floating container and the layout variables that made room for it are gone, so nothing can scroll under either control. The composer popup, the minimised message and Zajel's card sit in the corner as they already did on desktop.

**Still accessible:** at each size New opens Message / Event / Contact and Ask Zajel opens the assistant (`after/qa01-*-new-menu.png`, `after/qa01-*-assistant-open.png`). New's menu now uses the shared menu, so it gains arrow keys and Escape returning focus. While a message is being written New still turns into × and saves and closes it, as before.

**Tests:** `AppRail.test.ts` (both controls in the navigation, nothing `fixed`), `leave.test.ts` (New's Event and Contact still ask before leaving unsaved settings).

## QA-02 — Unread missing from row labels

**Reproduced, and in Chromium too.** The dot was an empty `<span title="Unread">`. Chromium leaves it out of the row link's name, which matches what the review saw in Safari. Worse, the name was everything inside the link run together, so the only rows containing the word "unread" were the *read* ones, from their "Mark as unread" button.

Updates tab, 50 messages, 4 unread (Chromium accessibility tree):

| | Before | After |
|---|---|---|
| Unread rows whose name says Unread | 0 of 4 | 4 of 4, once each |
| Read rows whose name contains "unread" | 46 | 0 |
| Names containing button names ("Archive", "Mark as…") | 50 of 50 | 0 |
| Names containing a raw URL | 6 | 0 |
| Longest name | 418 characters | 79 characters |

Example, before: `Select email from Brightline Store Brightline Store Sun Archive Star Remind me later Mark as read Delete More actions Your receipt for order 8841 https://click.e.brightline.example/ls/click?upn=… Your receipt for order 8841 is ready. …`

After: name `Unread, Brightline Store, Your receipt for order 8841, Sun`; description `Your receipt for order 8841 is ready. Thank you for shopping with us.`

**Change.**
- Each row link has an explicit name: state first, then sender, subject and the row's own date, then what else the row shows (message count, draft, attachment, starred, snoozed, labels). Built by `rowLabel()` in `src/lib/utils/row-label.ts`.
- The tidied preview is the row's description (`aria-describedby`), so it is available but not part of the name.
- The dot is hidden from the accessibility tree, so Unread is said once.
- The words sit in one table (`ROW_LABEL_TEXT`). The interface is English only today, so "localized" means that table is the single place a translation would replace. Times already follow the browser's locale.

**Count and label agree:** marking one row read moved the tab from "4 unread" to "3 unread" and the rows named Unread from 4 to 3 in the same refresh. **Focus changes nothing:** moving keyboard focus to an unread row sent no request and left it unread. Selection stays on the row's checkbox, separate from both.

**WebKit:** all 50 rows carry the label, the four unread ones start with "Unread,", and the dot is hidden. That confirms the markup, not what Safari's accessibility tree does with it.

**Tests:** `row-label.test.ts`, and five cases under "EmailList row names" in `EmailList.test.ts`.

## QA-03 — Previews with image placeholders and tracking links

**Reproduced** with eight fixture messages (identical text in both engines):

| Case | Before | After |
|---|---|---|
| The review's own example, subject "Monthly digest" | `[image: Example] Monthly digest Read the May issue` | `Read the May issue` |
| Redirect before prose | `https://click.e.brightline.example/ls/click?upn=u001.dGhp… Your receipt for order 8841 is ready. …` | `Your receipt for order 8841 is ready. Thank you for shopping with us.` |
| Angle-bracket links after prose | `is ready. View statement <https://links.lumen-savings.example/…> Manage alerts <https://…>` | `Your December statement is ready. View statement Manage alerts` |
| Link-only message | `https://trk.parcelpost.example/c/eJxVjDsO…` | `trk.parcelpost.example` |
| Signed URL | `to download: https://files.northwind.example/exports/2026-05.zip?X-Amz-Algorithm=…&X-Amz-Signature=… The link works for 24 hours.` | `Your export is ready to download: files.northwind.example The link works for 24 hours.` |
| Mixed Arabic and English | `[image: شعار قمر] عروض الربيع — Spring offers <https://trk.qamar-books.example/…> خصم ٢٠٪ على كتب التصميم حتى يوم الأحد. Free delivery over 50 د.إ` | `خصم ٢٠٪ على كتب التصميم حتى يوم الأحد. Free delivery over 50 د.إ` |
| A legitimate equation | `The fix is a[i] = b[i] + 1, so total = [x] + 2 when x > 0. See https://aziz.example/notes for the working.` | unchanged |
| Two image placeholders | `[image: Riverside Dental] [image: banner] Thanks for visiting. …` | `Thanks for visiting. Your next check-up is due in June.` |

Captures: `before/qa03-updates-previews-list-860.png` and `after/qa03-updates-previews-list-860.png` (a wide list, where the angle-bracket links showed).

**Change,** in `src/lib/utils/preview-clean.ts`, on the derived preview only. The message and its source are never touched.
- **Leading image placeholders** (`[image: …]`, `[image]`, `[cid:…]`, the object-replacement character) are removed, then the repeated subject is checked, in whichever order they come.
- **Links:** a tracking redirect is dropped when there are words to show; the address after a link's own words (`View statement <https://…>`) is dropped; a long or signed address that does lead somewhere is shown by its site; a short readable link stays as written. When a link is the only content, a readable one is kept and any other is shown by its site.
- "Tracking" means a known click-tracking host or path (SendGrid, Mailchimp, Mailgun and similar), or an opaque address on a `click.` / `trk.` / `links.` style host. A wrong guess either way is mild: the link is shown by its site or removed, never mangled.

**A second defect, found while reproducing:** the Phase 02 rule that drops a repeated subject also cut the head off sentences that merely start with it. "Your December statement is ready" became "is ready", and "Your export is ready to download" became "to download". The subject is now dropped only when something new follows it (a separator, a capital letter, a bracket or a link). A small letter, a digit or a script without capitals is the same sentence continuing, so it is kept.

**Accessible text** is the same string: the preview is the row's description (QA-02), and the row's name no longer contains it.

**Tests:** 11 new cases in `preview-clean.test.ts`, covering each row above, cut-off links, addresses in angle brackets that are not links, and timing on hostile input.

## QA-04 — Empty-reader prompt exposed behind the editor

**Reproduced.** With no message selected, New message opens the editor over the empty pane. "Select a message to read" and the search hint stayed in the page and the accessibility tree behind it.

| State | Composer | Prompt in page and accessibility tree, before | After |
|---|---|---|---|
| Idle | closed | yes | yes |
| New message | in the pane | **yes** | no |
| After Escape | in the pane (Escape doesn't close it) | **yes** | no |
| Minimised | bar in the corner | yes | yes |
| Restored | in the pane | **yes** | no |
| Closed | closed | yes | yes |

Captures: `after/qa04-1-idle-reader.png` to `qa04-4-closed-reader-again.png`; WebKit `webkit-after/qa04-composing-integrated.png`.

**Change.** The prompt is rendered only while the composer is not in the pane, so the two are one or the other. The pane element itself stays, because the composer is measured against it. Focus enters the To field on open, as before. The folder list and the message list stay reachable beside the editor (checked by hit-testing a sidebar link and a row).

**Test:** "EmailList empty reading pane while writing".

## QA-05 — Labels

| Location | Before | After |
|---|---|---|
| Appearance | "Column widths" with Folders / Message list / List height | "Panel sizes" with Reset folder width / Reset list width / Reset list height. The reset confirmation says "panel sizes" too. |
| Appearance preview | "Made-up mail. Nothing here is opened or marked read." | "Sample messages. Your inbox stays unchanged." |
| Inbox tabs | "about under $0.01" (three places) | "under $0.01". $0 reads "$0"; exactly one cent reads "about $0.01". |
| Inbox row hover | Six buttons, 154 px of a 324 px sender line at a 400 px list | Archive, Delete and More (76 px) when the list is under 520 px; More then holds Star, Remind me later and Mark as read too. All six from 520 px up. |
| Assistant | "Ask Zajel" on desktop, "Open Zajel" on phones | "Ask Zajel" everywhere, pressed while open |

Captures: `after/qa05-*.png`.

Notes:
- **Case of "under $0.01".** It sits mid-line in every place it appears ("… sorted this month · under $0.01 · last sorted 2h ago"), so it is lower case like its neighbours. Say if you want it capitalised regardless.
- **"Narrow" is under 520 px,** which includes the default 420 px list. So the default view now shows three buttons, and widening the list brings back six.
- **Full sender on focus.** The sender line now carries the whole name and address as a tooltip, and the row's accessible name always has the full sender line, whatever the buttons cover.

**Tests:** `EmailRowActions.test.ts` (new), `summary.test.ts` (zero, just under, the boundary), `appearance/page.test.ts`, `AppRail.test.ts`.

## QA-06 — Password-manager suggestion over the composer

**Not reproduced, and no change made.** The review said to change the app only if the problem is attributable to its markup. From the markup it is not:

| Field | Markup |
|---|---|
| To (focused when a blank message opens) | `<input type="text" autocomplete="off" aria-label="To">`, no `name`, no `id` |
| Subject | `<input type="text" aria-label="Subject">` |
| Body | a `contenteditable` element |
| Around them | no `<form>`, no password field, no `type="email"`, no `autocomplete="username"` or `"email"` |

Nothing marks these as sign-in fields. The only "email" a heuristic could read is the dialog's label, "Compose email".

What I could not do: run Safari with your password-manager extension, or compare it with a clean profile. If the clean-profile comparison shows it is the extension, one option that leaves password management alone everywhere else is to mark the To and Subject fields as not credentials with the managers' own opt-out attributes. I have not added them, since nothing shows the app is at fault.

## Push "couldn't be turned on for this device" on Brave

Reported during this work. **Most likely cause:** Brave ships with its push service switched off ("Use Google services for push messaging", under Privacy and security). With it off, subscribing fails even when notifications are allowed for the site. I did not reproduce this on your Brave.

**What the app did:** every failure, whatever its cause, produced the same sentence.

**Change:** `subscribePush` now reports why it failed, and the Notifications page says so:
- Brave's push service refused: names the setting, and says to restart Brave.
- Another browser's push service refused: check the connection and that it isn't a private window.
- The background worker isn't running: reload the page (it never runs in a private window).
- Notifications blocked for the site; push not supported; the server didn't register the device: each says that.
- Unknown: the old sentence.

If the Brave setting is already on where you see the message, the new text will name the actual cause next time.

**Tests:** `notifications.test.ts` (new), `push-problem.test.ts` (new), one new case in `notifications/page.test.ts`.

## Checks

Run on `qa-safari-repairs`, Node 26.

| Check | Result |
|---|---|
| `npm run lint` | 0 problems |
| `npm run check` | 0 errors, the same 10 warnings as `main` |
| `npm test` with `NODE_OPTIONS=--no-experimental-webstorage` | 2,526 of 2,526 pass (256 files) |
| `npm test` on plain Node 26 | 2,517 of 2,526 pass. The 9 failures are the known ones in `RecipientInput.test.ts` and `calendarNotify.test.ts` (Node 26's built-in storage), unchanged from `main`. |
| `npm run build` | passes |

`main` had 2,487 tests; 39 are new. Chromium and WebKit captures: no page errors and no dialogs in either after-run.

## Not tested

- **Safari itself, any item.** To have me run the same checks in real Safari, turn on Safari → Settings → Developer → "Allow remote automation" and say so.
- **Safari's accessibility tree and VoiceOver speech** (QA-02, QA-04). The pass criteria ask for VoiceOver to identify the four unread rows exactly once; that needs a person. The Chromium tree and the WebKit markup are what was verified.
- **Browser zoom as such.** 200% was emulated as a 720 px viewport, which is what it lays out as.
- **Real phones:** touch, the iOS home indicator area and the on-screen keyboard. Phone sizes were emulated viewports.
- **Light theme and the other accents** for the docked buttons. Dark only was captured.
- **QA-06 with a password manager** installed.
- **Brave push** on your own browser.
- **Node 22 and 24.** CI runs them on a pull request; only Node 26 is on this Mac.

## Seen, not changed

- Restoring a minimised message leaves focus on the page, not in the editor. Same before and after.
- At 720 px the header leaves a gap to the right of the account picture. Same before and after.
- A tracking link in the middle of a sentence is removed whole, which can leave "See the offer at." Rare in practice; showing its site there is an alternative.
- An Arabic subject repeated at the start of a preview with no separator after it is now kept, because without capitals a repeat can't be told from a sentence continuing.
- On tablets New's menu opens below it and covers the rail's icons while open.

## Decisions for you

1. **New's place and shape:** a filled circle at the end of the phone tab bar and at the head of the tablet rail.
2. **Row buttons:** Archive and Delete as the two kept, and 520 px as "narrow".
3. **"under $0.01"** lower case mid-line, or capitalised.
4. **QA-06:** leave as is, or add the opt-out attributes after your clean-profile comparison.
5. **The Brave push change:** in the same pull request as the QA repairs, or its own.

## Rollback

No migrations, no new preferences, no stored data changed. The work is two commits on `qa-safari-repairs`: the QA repairs, and the push message on its own. Closing the pull request discards both; after a merge, reverting the merge commit restores `main` as it was. `.claude/launch.json` is a separate local change and stays uncommitted.
