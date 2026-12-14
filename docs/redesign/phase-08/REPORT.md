# Zajel redesign — Phase 08 handoff: Rules and account protection

**Owner decision:** Pending until Dillion chooses approve, revise or revert.

## Phase and scope

Phase 08, review §§17 and 19. Starting revision `661b6af` (Phase 07). Committed locally on branch `phase-08-rules-security`, stacked on Phase 07. Nothing pushed, merged or deployed.

## Result

**Ready for review.** Rules say precisely what they do and why they don't run, and two look-alike switched-off rules can be told apart and opened correctly. Security opens with a protection summary that never claims more than the server reports. Rule evaluation, authentication and confirmation flows are unchanged. "Last run" isn't recorded anywhere, so the list says so rather than inventing one.

## User-visible changes

**Settings → Folders & labels**
- **Needs your attention:** each switched-off rule shows its name with a short id of its own (#a7k2), where it files mail and what kind of place that is ("Folder: Travel"), its conditions, and any condition this version no longer supports, in its old words, never rebuilt as a working condition. An explicit **Review rule** button opens that rule. Its accessible name includes the id and destination, so two rules called "Travel receipts" announce differently.
- **All rules, in order:** each rule is numbered in the order it runs and shows a status chip: **On**, **Off**, **Switched off** (by an upgrade, with the reason) or **Destination missing** ("The folder it files into no longer exists, so it moves nothing"). Its destination's kind (Folder, Label, System folder, No move) appears beside the summary. A note says when each rule last ran isn't recorded.
- **Rule editor:** a "What it does" box describes the rule's effect in plain words before anything is saved ("Mail where from contains 'sahil-air.example' is moved to Receipts and is marked read."). It also says whether saving will run it: for an upgrade-switched-off rule, "Saving as an exact rule switches it on. Plain Save keeps it switched off."; for an off rule, "saving keeps it off". Switched-off rules stay off unless that button is pressed.
- Folders and labels were already separate sections with their own icons; they now use the Phase 05 headings.

**Settings → Security**
- **Account protection** summary at the top: two-factor sign-in, recovery codes (counted, never shown: "7 left", "None left: make new ones", or "Not available while two-factor is off"), passkeys ("1 set up", or "None set up (this browser can't add one)"), and signed-in devices. Each line links to its section. Each fact reads **Checking…** until the server answers and **Unknown** if it doesn't, never On without evidence. The page starts from Checking for each mail account (the settings layout already redraws it per account), so nothing stale carries over.
- Destructive actions stand apart: "Turn off" for two-factor sits after a divider in danger colour, and "Sign out" for other devices is in danger colour. Password, authenticator, passkey and session actions keep their existing flows and step-up confirmations.

**To reproduce locally:** with two look-alike flagged rules in the sandbox (`scratchpad/db/phase08-rules.sql`), open Settings → Folders & labels and use each Review rule; open Settings → Security.

## Acceptance

| Check | Result | Evidence |
|---|---|---|
| Two identical rule names open different, correct records | **Pass.** Live: "Travel receipts #a7k2, filing into Travel" opened the rule whose old condition was "is a booking confirmation" and whose effect says "moved to Travel"; "#q9m4, filing into Receipts" opened "is a receipt for a paid fare", "moved to Receipts and marked read". Unit test: same, with a folder and a label. | `04`, `05`; `measurements.json › reviewButtons, openedFirst, openedSecond`; `folders-labels/page.test.ts` |
| Missing destination, missing condition and unavailable last run are distinct | **Pass.** "Destination missing" chip and reason on the rule filing into a deleted folder; "Also needed, and no longer supported: Jev judged: '…'" on the flagged rules; a single note that last-run times aren't recorded. Each state is unit-tested. | `01`, `02`; `ruleStates`; `describe-recovery.test.ts` |
| Inspecting a rule never runs, saves or reorders it | **Pass.** Opening both look-alikes made 0 rule writes (live, with the page's requests watched), and the page test asserts no writes after opening. The database showed both rules still off and flagged afterwards. | `ruleWritesWhileInspecting` |
| Test configured, unconfigured, loading, error and account-switch states with mocks | **Pass.** Six Security page tests: Checking while waiting; configured (On, 7 left, 1 set up); unconfigured (Off, not available, none set up); Unknown on a 500 and on a network error; codes never shown; back to Checking when drawn for another account. Live: the sandbox login reads Off, not available, none set up. | `06`; `protection`; `security/page.test.ts`, `overview.test.ts` |
| No stale status flashes across accounts | **Pass**, by construction (each fact starts at Checking and the page is redrawn per account) and by test. | `security/page.test.ts` |
| No credentials, codes or device identifiers in screenshots or logs | **Pass.** No recovery code pattern on the page; device rows show a browser and OS name only, as before. | `recoveryCodesVisible: false` |

## Tests

| Check | Outcome |
|---|---|
| `npm run lint` | Pass |
| `npm run check` | Pass, 0 errors, 10 warnings (unchanged) |
| `npm test` (Node 26) | 2,403 of 2,412 pass; the 9 failures are the known Node 26 storage issue |
| `npm test` with `--no-experimental-webstorage` | **2,412 of 2,412 pass** |
| `npm run build` | Pass |
| New tests | `describe-recovery.test.ts` (5: look-alikes, folder paths and system names, states kept apart, old conditions shown not rebuilt, effect wording), `overview.test.ts` (5), `security/page.test.ts` (6, new), 2 new rules-page tests (look-alike recovery with no writes, the effect box). Existing rules-page tests now open rules through Review rule. |
| Browser | Chromium 159 (Brave, headless), macOS. Safari not tested. |

## Visual evidence

`docs/redesign/phase-08/before/` and `after/` with `measurements.json`; `compare/` (out of git) pairs them. The fixture is five synthetic rules: two look-alike switched-off "Travel receipts" rules (Travel vs Receipts), a running rule, one whose folder is gone, and one that is off.

| File | Shows |
|---|---|
| `01` | Folders & labels with Needs your attention |
| `02`, `03` | All rules, in order: dark and light |
| `04`, `05` | Review rule on each look-alike |
| `06`, `07` | Security: dark and light |
| `08`–`10` | Phone (rules, security) and 200% zoom |

## Open decisions

1. **Last run.** Nothing records when a rule last acted. Proposal: a `last_matched_at` column the rules engine sets when a rule acts on a message, shown as "Last acted 2h ago". That is a migration, so it isn't done here.
2. **The short id** is the last four characters of the rule's stored id. It is stable and unique enough to tell look-alikes apart on one screen, but it isn't a name; the destination is the main difference shown.
3. **"Save as exact rule" still switches a flagged rule on**, as the server defines it. The editor now says so before saving. A separate "save, keep off" path already exists (plain Save).
4. **The device count** on the sandbox (163) comes from the review harness signing in for every capture; a real account shows its own sessions.

## Changed paths

```
src/lib/rules/describe.ts (+ describe-recovery.test.ts)   paths, kinds, short ids, states, old conditions, effect text
src/routes/(app)/settings/folders-labels/+page.svelte (+ test)   attention rows with Review rule; numbered, stated rules list
src/lib/components/settings/RuleEditor.svelte          "What it does" before saving
src/lib/security/overview.ts (+ test)                  new: protection summary
src/routes/(app)/settings/security/+page.svelte (+ page.test.ts)   summary, anchors, destructive actions apart
```

## Rollback

Revert this phase's commit ("Redesign phase 08: rules and account protection"). No stored data, rule records, endpoints or permissions changed. The synthetic rules exist only in the sandbox database.
