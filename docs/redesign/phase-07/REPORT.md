# Zajel redesign — Phase 07 handoff: Notifications and calendar

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 07, review §§14 and 18. Starting revision `30b8148` (Phase 06). Committed locally on branch `phase-07-notifications-calendar`, stacked on Phase 06. Nothing pushed, merged or deployed.

## Result

**Ready for review, with a gap list.** The working preferences and device states are grouped and labelled honestly. **Quiet hours are withheld:** nothing enforces them today, so a proposal is below instead of switches. Only one calendar preference exists (Week starts on); the others the review lists are recorded as gaps.

## What the services actually enforce today

| Capability | Where it is enforced | Works while the app is closed? |
|---|---|---|
| Notifications on/off for the account (`notifications`) | Server push worker (`src/lib/server/push/worker.ts`) and the open app | Yes (push) |
| Which folders notify (`notification_folders`) | Push worker query, and the open app | Yes |
| New and changed calendar events (`notify_calendar_events`) | The open app (`calendarNotify`) | No, only while open |
| Event reminders (`notify_event_reminders`) | Push worker (VALARM timers) and the open app | Yes |
| Push per device (subscription) | Push worker sends to subscribed devices; each device keeps its own on/off | Yes |
| Device permission (`Notification.permission`) | The browser alone | — |
| Telegram: urgent mail, pause, confirm in chat | Telegram notifier on the server; "urgent" is decided by Jev | Yes |
| Important / rule-based choices for push | Not supported (push notifies by folder only) | — |
| Quiet hours, weekends, time zone, calendar-aware focus, urgent exceptions | **Nothing enforces them** | — |

## User-visible changes

- **"Where they go"**: one row per delivery channel, each with a status: **On**, **Off**, **Blocked**, **Paused**, **Unavailable** or **Not allowed yet**, and a line saying why.
  - **In this browser** (shown while Zajel is open): Off when the account is off, Blocked when the browser refused (with how to undo it in the browser's settings), Not allowed yet when the account wants it but this browser was never asked, Unavailable when the browser can't (with the Home Screen note on iPhone and iPad).
  - **Push to this device** (arrives while closed): the same, plus Off on this device when only this one is off.
  - **Telegram**: Unavailable when the server has no bot, Off when not linked, Paused, or On.
- The main switch now says what it covers: "For your account, on every device you allow." The page explains that device permission is separate.
- **Example notification**: a made-up notification (Mira Sato, "Design review notes"), drawn on the page. Nothing is sent and the browser isn't asked.
- **Devices receiving push**: an icon per device (phone or computer, from what the browser says it is), "Receiving push", "Last notification 3h ago" or "No notification sent yet", and when it was turned on. "This device" appears only when the server knows it is (the subscription belongs to this session). A note says how to stop push on another device; there is no remote removal (see gaps).
- **Settings → Calendar**: Week starts on, plus "Event notifications", a link to the calendar part of Notifications showing whether reminders are on. Calendar stays under Organization (moved there in Phase 05), at its original address.

**To reproduce locally:** open Settings → Notifications. Block notifications for the site in the browser and reload to see Blocked. Open Settings → Calendar.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Check a blocked browser permission, paused Telegram, an unknown device and folder-specific selections using fixtures | **Pass.** Blocked: with the browser's permission set to denied, both device channels say Blocked, with the reason (live capture and unit test). Paused Telegram: Paused (unit test with a linked, paused fixture; the sandbox has no bot, so live it says Unavailable). Unknown device: listed as "Unknown device" with its last notification and *not* marked This device, while the current one is (unit test). Folder selections: a profile notifying only for "News" kept exactly that when another setting was saved (unit test). | `03`; `blockedChannels`; `notifications/page.test.ts › where they go`; `channels.test.ts` |
| Opening the page never requests permission or sends a real notification | **Pass.** With `Notification` and `showNotification` instrumented, opening the page made 0 permission requests and showed 0 notifications, and permission stayed "default" (live). Also unit-tested. | `openedQuietly`, `permissionAfterOpen` |
| Where scheduling exists, test overnight hours, weekends, urgent exceptions and DST with Europe/Dublin | **Not applicable.** No scheduling exists; see the quiet-hours proposal. | — |
| The calendar reflects each exposed setting after reload without changing existing events | **Pass.** Week starts on Sunday: the month grid began on Sunday, and again after a reload. No create, update or delete calendar requests were made. | `06`; `monthHeaderSunday*`, `calendarWrites` |

## Gap list: server features to propose

1. **Quiet hours (withheld from the UI).** Smallest useful contract: per-login preferences `quiet_start`, `quiet_end` (local time), `quiet_days` (which days), `quiet_tz` (IANA zone, default the browser's) and `quiet_urgent` (let Jev-urgent mail through). The push worker and the Telegram notifier check `isQuiet(prefs, now)` before sending and drop (not delay) inside the window. Needs tests across midnight, weekends and both Europe/Dublin DST changes, with a controlled clock. Calendar-aware focus would also need the push worker to read busy events, a bigger change.
2. **Remote device removal.** `/api/push/devices` doesn't return an id, and `DELETE /api/push` needs the device's own endpoint. Proposal: return an opaque per-subscription id and accept `DELETE /api/push/devices/:id` for the signed-in user.
3. **"Important" and rule-based push.** Push notifies by folder. Telegram has urgent mail via Jev. Matching push to Jev's urgency or to a rule would need the worker to read those decisions.
4. **Calendar preferences.** Not stored today: default view (the calendar reopens on the last view used, `calendar_view`, which changes with use, so it isn't offered as a setting), working hours (the day grid always scrolls to 07:00), default event duration (always 1 hour), default reminder (always 10 minutes), weekend visibility, 12/24-hour time (follows the browser's locale), and a secondary time zone. Each needs a key, a reader in the calendar page and a control. Offering them before they work would mislead.
5. **New and changed event alerts while the app is closed.** Today they only show while the app is open.

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,385 of 2,394 pass; the 9 failures are the known Node 26 storage issue |
| `npm test` with `--no-experimental-webstorage` | **2,394 of 2,394 pass** |
| `npm run build` | Pass |
| New tests | `src/lib/notify/channels.test.ts` (6: every state for each channel, account vs device, the iPhone note, device kinds), 6 new Notifications page tests (no prompt or notification on open; Blocked and Not allowed yet; account off vs refused; paused and unconfigured Telegram; unknown device and This device; folder choices kept) |
| Browser | Chromium 159 (Brave, headless), macOS, with the browser's notification permission set to denied and to granted through the DevTools protocol. Safari not tested. |

## Visual evidence

`docs/redesign/phase-07/before/` and `after/` with `measurements.json`; `compare/` (out of git) pairs them.

| File | Shows |
|---|---|
| `01`, `02` | Notifications, dark and light |
| `03` | The browser's permission blocked |
| `04` | Account on and the browser allowing |
| `05`, `06` | Calendar settings; the calendar with the week starting on Sunday |
| `07`, `08` | Phone; 200% zoom |

## Open decisions

1. Whether to build quiet hours (gap 1) as the next server feature, and whether to drop or hold notifications inside the window.
2. Whether "Not allowed yet" should get a button of its own to ask the browser. Today, turning the main switch on asks (only in answer to that click), as before.
3. The example notification is static text on the page. A "send me a test" button would mean sending a real notification, which this phase must not do.

## Changed paths

```
src/lib/notify/channels.ts (+ test)                    new: channel and device states
src/routes/(app)/settings/notifications/+page.svelte (+ test)   channels, example, device rows
src/routes/(app)/settings/calendar/+page.svelte        link to event notifications
src/lib/icons.ts                                       device and Telegram icons
```

## Rollback

Revert this phase's commit ("Redesign phase 07: notifications and calendar"). No stored preferences, keys, endpoints or permissions changed: this phase is presentation over the existing contracts.
