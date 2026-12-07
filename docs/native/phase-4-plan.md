# iPhone Phase 4: premium enhancements, build plan

December 7, 2026. Branch `claude/ios-phase4` from `claude/ios-phase1` at `82e155abb` (Phases 1 and 2), worktree
`.claude/worktrees/ios-phase4`. Scope is the roadmap's "Phase 4: premium enhancements"
(`docs/native/ios-app-roadmap.md`), built to its "Interaction, motion and state standards".

Release sequence (unchanged): build and test locally on fictional data and local stand-ins, Codex verifies, hosted QA
on a Vercel Preview, Development acceptance, then Jose approves the exact build before any main merge, production
promotion or App Store submission. Local commits only. No push, PR, deploy, paid work or Apple account change here.

## The roadmap items

| Item | What it needs | Waits on | Now |
|---|---|---|---|
| Drag to move and resize shifts | A time grid (the week screen has lists only), Kit drag maths, the existing check and edit routes | Nothing | Build |
| Undo the last schedule change | The store remembers the last edit; undo sends the same edit route with a version check | Nothing | Build |
| Invite by QR code | The existing invitation (same token type and service) shown as a QR; one new native route, migration 0105 | Jose chose option A, 15 minutes (Dec 7) | Built, app and server |
| AlarmKit break alarm | iOS 26 AlarmKit, `NSAlarmKitUsageDescription`, opt-in in More, availability guard | Out of the first release (Jose, Dec 7) | Not built |
| Owner "Today's floor" Live Activity | ActivityKit types in `Shared/`, push-to-start, the widget extension | Phase 3 (extension, push tokens, App Group) | Wait |
| Push-updated Owner widgets | iOS 26 widget push (`apns-push-type: widgets`) on Phase 3's On now and Needs you | Phase 3, Push capability | Wait |
| Control Center controls | `ControlWidget` (iOS 18) in the widget extension, driven by Phase 3's App Intents | Phase 3 | Wait |
| Accessibility Nutrition Label | VoiceOver and 200% text pass on every common task | Left blank for the first release (Jose, Dec 7) | Draft kept for later |

Features the web keeps off (pay, open shifts, cover offers, Updates) stay off.

## Decisions by recommendation

1. **Drag lives in a Day time grid.** Day view shows the day as a vertical time grid (60 pt per hour) at standard text
   sizes. Week and People keep their lists. At accessibility text sizes Day view keeps today's list, because blocks
   can't hold large text. Changing the day stays in the Move sheet.
2. **Gestures.** Long press (0.25 s) lifts a block, then drag moves it. The top and bottom grips resize it, with 44 pt
   tall hit areas. A tap opens the editor. In the grid, long press drags, so Duplicate, Move and Delete live in the
   editor and as named VoiceOver actions. The Week list keeps its long-press menu.
3. **Snap to 15 minutes**, the grid's step. The block and a label show the new start, end and length while dragging.
   A shift that started off the step (9:07) lands on it (9:00 or 9:15).
4. **Limits.** A dragged shift is at least 30 minutes and under 24 hours, and starts on its own day (00:00 to 23:45).
   It may end after midnight; the label then says "ends the next day". The editor still allows any length.
5. **Before saving**, the drop runs the editor's check (`/shifts/check` with the shift's ID). A blocking issue puts the
   block back and shows the reason in the editor's words (`ShiftWords.reason`) as a refused note. If the check can't
   run, the save still goes, because the server checks again. Warnings don't stop the save; the result line names them.
6. **Saving** uses the shift edit route against the version on screen, as the editor does. "Changed" puts the block back
   and says someone changed the shift; the week reloads.
7. **Undo covers edits to an existing shift** (drag, resize, and editor edits or moves). It doesn't cover add, delete,
   Copy last week or Publish, which have their own confirmations. Undo sends the previous values through the same
   route against the version our edit produced. If anyone changed the shift since, nothing is written and the note
   says so.
8. **Undo on a published week.** An edit in a published week is held: people see it only when the Owner publishes, and
   no one is notified by an edit or its undo. So undo works the same before publishing. Publishing ends undo, because
   people have seen the change; the Owner edits the shift again and publishes. Undo also ends at the next schedule
   write, a week change, or leaving the Schedule tab.
9. **Feedback.** `.threshold` when a block lifts, `.selection` on each snap, `.success` only on the server's save,
   `.warning` on a refusal, `.error` when the outcome is unknown or offline. Reduce Motion: no lift scale, shadow or
   spring; the block moves step by step and returns with a fade.
10. **VoiceOver.** Drag is never the only way. Each block is a button that opens the editor (time pickers), with named
    actions Duplicate, Move, Delete, and Undo when there is one. Undo is also a visible button on the result note.
11. **QR invite (Jose's decision, Dec 7, 2026: "A, 15-minute QR").** The QR carries a fresh invitation link. His
    limits, and loosening any of them is a new security decision for him:
    - It expires 15 minutes after it's issued and works once.
    - Issuing it retires any earlier link for that person, emailed or QR.
    - It shows only on the Owner's own screen: no Share and no Copy, and nothing read aloud (VoiceOver hears "QR code
      to set up Rosa's account").
    - It hides while the screen is shared or captured and while NEVORA isn't in front, and leaving NEVORA, closing
      the sheet or reaching its expiry drops it.
    - It's never stored, logged or printed: the server keeps only its digest, the reply is no-store, and a replay of
      the same operation returns no link.
    - When the account is set up from a QR, the person gets an email notice (EN and ES, per voice.md), so a setup
      they didn't do is visible to them. Tests use stand-ins only.
12. **AlarmKit break alarm** (out of the first release, Jose, Dec 7, 2026; kept for later): off by default, in More, only on iOS 26 or later with AlarmKit authorized; it
    alarms at the end of the break the person starts on the Clocker. Its copy says the alarm is a reminder and the
    Clocker record is what counts.

## Needs Jose

1. **Security: QR invite.** Decided Dec 7, 2026: option A with a 15-minute link (decision 11). Built on that basis;
   anything looser goes back to Jose.
2. **Apple account:** Push Notifications and App Groups (Phase 3's list) also unlock the Owner Live Activity and widget
   push here. AlarmKit needs no capability, only the usage string.
3. **Minimum iOS:** decided Dec 7, 2026: iOS 18 (merged from `ios-nevora` at `c37f2a2b3`). Phase 4 code has no
   availability checks below it.
4. **VoiceOver:** decided Dec 7, 2026: the App Store accessibility label stays blank for the first release. A
   30-minute VoiceOver script runs on TestFlight instead (written by the parent session); Phase 4 keeps its VoiceOver
   labels and actions (Day grid blocks, Undo, the QR sheet) ready for it. The draft stays for a later release.

## Server work: invitation link (built here, Dec 7, 2026)

Claude owns this server logic and migration on this branch; Codex deploys. New files:

- `db/migrations/0105_invitation_qr.sql`, a base migration after `0104` (below for why). It adds two tables and
  changes none:
  - `company_invitation_qr_issues`: which invitations went to the Owner's phone. Append-only (`nevora_immutable_ledger`).
  - `company_invitation_qr_notices`: the activation notice queue (QUEUED, then PROVIDER_ACCEPTED or FAILED; at most 5
    attempts).
  - Grants: SELECT and INSERT on the first, SELECT, INSERT and UPDATE on the second, to the app role.
- `src/lib/auth/invitations/qr.server.ts`: `issueInvitationQr`. The same Owner guards, version checks, eligibility and
  issue counters as `issueOrRevokeInvitation` (3 per person and 300 per company each 15 minutes, shared with email
  invitations), the same retirement of earlier links (`REISSUED`), a 15-minute `expires_at`, the digest only, a QR
  issue row instead of an email, and an assertion that the lifetime is at most 15 minutes. Its operation hash has its
  own space, so an email operation ID never replays as a QR. A replay returns `link: null`. No channel (the company
  can't send account email, so no notice could go out) means `unavailable`, `delivery_unavailable`.
- `src/lib/auth/invitations/qr-notice.server.ts`: `sendQrActivationNotices` sends queued notices to the registered
  email (right after activation, and on later QR issues for any that didn't go out). It never logs an address.
- `src/app/api/mobile/v1/owner/team/[employeeId]/invitation/link/route.ts`: `POST`, Owner session only, body is the
  ISSUE command of `POST /invitation`. Replies 200 `{ state: "done", link, expiresAt }`, 409 `changed`, 429 `limited`
  with `Retry-After`, 400 `invalid`, 202 `unknown`, 503 `unavailable` (`qr_unavailable` when there's no account
  email). The reply is no-store.
- `src/test/integration/native-owner-qr-invitation.integration.ts` and `vitest.native-owner-qr-invitation.config.mts`
  (4 tests, below), added to the server matrix in `.github/workflows/ios-nevora.yml`.

Changes to existing files, each minimal and contract-preserving:

| File | Change | Why |
|---|---|---|
| `src/lib/auth/invitations/model.ts` | `DeliveryState` gains `SHOWN_IN_PERSON` | The truthful state for a QR; recording PROVIDER_ACCEPTED would be untrue |
| `src/lib/auth/invitations/service.server.ts` | Exports its guards and readers for `qr.server.ts`; the status and receipt read `SHOWN_IN_PERSON` when a QR issue row exists; the receipt validator accepts it | One set of Owner guards and limits, not a copy; email invitations read as before |
| `src/lib/auth/invitations/claim.server.ts` | The consume transaction inserts the notice row for a QR invitation; after commit, a best-effort send | The notice is queued atomically with the activation and can't be skipped |
| `src/lib/auth/account-email-copy.ts` | `qrActivationNoticeEmail`, EN and ES | The notice's copy, built like the other account emails |
| `src/components/company-access/commands.ts`, `access-copy.ts` | The web Team card accepts and describes `SHOWN_IN_PERSON` | The web reader validates delivery values strictly and would otherwise reject the status |
| `db/migrations/order.ts`, `src/test/integration/local-postgres.ts`, `release1-migrations.integration.ts` | `0105` appended to the base list | The order test and the upgrade rehearsal keep these in step |
| `src/lib/company-bootstrap/manifest.generated.ts` | Regenerated (`node scripts/onboarding-manifest.mjs --write`) | The manifest checks every migration's bytes |
| `docs/product/specs/codex-joint/DEPLOY-RUNBOOK.md` | Step 5 gains `0105` | Deploy order |

Why a base migration: the invitation tables come from `0032`, a final migration pinned to the recorded Development
baseline (`release1-migrations` compares `FINAL_MIGRATIONS` with it, and the rehearsal plan uses it). Altering them
would change that pinned list. `0105` only adds tables keyed by the invitation ID, so it runs in either position.

Deploy order: apply `0105` before the app code. The invitation status (web and iPhone) and every activation read the
new tables, so code without the migration would fail those reads.

## Tests

- Kit: drag maths (snap, clamp, crossing midnight, minimum and maximum length, off-step starts) and the undo state
  (recorded on edit, not on create, cleared by publish and by other writes, version-checked, refused when changed).
- UI (OwnerScheduleUITests stand-in, new Phase 4 tests): drag and resize in EN and ES, the largest text size (list
  fallback), Reduce Motion, refusal, undo; QR sheet with the link hidden from captures and no Share or Copy.
- PostgreSQL (`native-owner-qr-invitation`): exactly 15 minutes, the digest only (the bearer appears in no row),
  `SHOWN_IN_PERSON` on the status and receipt, replay without the link, single use, the notice queued in the
  activation and sent once through a stand-in mailbox, no notice for an expired QR, earlier emailed and QR links
  retired, the fourth issue in 15 minutes limited (email or QR) with no writes, another company's Owner, a Manager and
  a company without account email refused with no writes.
- Leak scan: the stand-in records every link it issues; the scan fails if any proof appears in a screenshot,
  attachment or log. No capture is taken while a code is on screen. Audit rules as in the existing
  helpers: disabled controls exempt, contrast and text-size readings counted only when a recheck confirms them,
  NOT AUDITED never counted as passed, a failure rerun alone once before it's called real.

## Status

- Plan: `eea6ec334`.
- Drag, resize and undo: Kit `90d14f2e1` (ShiftGridTests 14, ScheduleUndoTests 9), app `0775be39a`.
- Invite by QR code, app side: `83033763b` (InvitationCodeTests 7). Kit total 215 passing. Jose's limits (15 minutes,
  no Share or Copy, hidden when away, the notice) applied in the commit after the server's.
- Invite by QR code, server side: `b17b74c90`. Local disposable PostgreSQL on fictional data: type check clean,
  `native-owner-qr-invitation` 4/4, `company-access-integration` 620/620, `release1-migrations` 25/25, migration order
  6/6. Not yet on any hosted environment.
- UI tests (`d851e2ecb`, `3de6cc0ec`), Dec 7, 2026, on the iPhone 18 Pro Simulator (DCE0012A) with local fictional
  stand-ins, each test alone; leak scan 0 in every run (the Owner password and every QR proof issued):
  - Phase4ScheduleUITests: test1 (EN drag, resize, undo) pass, also with Reduce Motion (set back to off and read back);
    test2 (ES) pass after the fix below; test4 (ES, largest text, list fallback) pass; test3 (refusals) **open**: the
    refusals work, but the audit still counts one "Text clipped" with no element on the refused-check screen. The
    contrast reading on the "changed since" note was confirmed on the recheck in 1 of the 3 runs that reached that
    screen and not in the other 2, including the last run: not real (the note was read during its arrival). Not rerun
    with a wait-until-hittable step, since the Simulator went back first.
  - Phase4InviteCodeUITests: test1 (show and leave), test2 (not available), test3 (ES, largest text) pass. Only the
    intro and after-leaving images are kept; nothing captured while a code showed.
  - OwnerScheduleUITests 5/5 pass (on the build before the hour-column change).
  - Fixed from these runs (`3de6cc0ec`): the hour column now scales and never shrinks its labels (the audit reported
    the shrunk labels as clipped); Spanish times no longer end a sentence ("p. m.." read twice); the scheme keeps no
    automatic screenshots or screen recording; the refusal test lets the grid settle before its first hold.
- AlarmKit break alarm: out of the first release (Jose, Dec 7, 2026); not built.
- Accessibility Nutrition Label: left blank for the first release; the draft stays for later.
- Release sequence: Codex deploys `0105` then the app code to a Vercel Preview for hosted QA, then Development
  acceptance, then Jose approves the exact build before any main merge, production promotion or App Store submission.
