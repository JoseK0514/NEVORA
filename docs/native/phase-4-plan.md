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
| Invite by QR code | The existing invitation (same token type and service) shown as a QR; one new native route | **Jose: security** (below) | Build the sheet; route off until yes |
| AlarmKit break alarm | iOS 26 AlarmKit, `NSAlarmKitUsageDescription`, opt-in in More, availability guard | Jose: min iOS (below) | If time allows |
| Owner "Today's floor" Live Activity | ActivityKit types in `Shared/`, push-to-start, the widget extension | Phase 3 (extension, push tokens, App Group) | Wait |
| Push-updated Owner widgets | iOS 26 widget push (`apns-push-type: widgets`) on Phase 3's On now and Needs you | Phase 3, Push capability | Wait |
| Control Center controls | `ControlWidget` (iOS 18) in the widget extension, driven by Phase 3's App Intents | Phase 3 | Wait |
| Accessibility Nutrition Label | VoiceOver and 200% text pass on every common task | Jose's VoiceOver pass by hand | Draft only |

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
11. **QR invite.** Recommendation: the QR carries a fresh invitation link (option A below). It shows only on a sheet on
    the Owner's phone with the link's expiry, a Share button (the share sheet) and Copy (clipboard on this device only,
    cleared after 5 minutes). Showing a QR replaces any emailed link. The link is never logged, never kept after the
    sheet closes, and never captured in test screenshots.
12. **AlarmKit break alarm** (if built): off by default, in More, only on iOS 26 or later with AlarmKit authorized; it
    alarms at the end of the break the person starts on the Clocker. Its copy says the alarm is a reminder and the
    Clocker record is what counts.

## Needs Jose

1. **Security: QR invite (blocking that route).** Today the activation link is email-only by design: the server stores
   only its digest and sends the link to the person's registered email. Whoever holds the link can set that person's
   password. A QR means a new native route (new files only) that issues the same invitation and returns the link to
   the Owner's phone. (A) real invitation link in the QR, recommended for in-person onboarding; (B) the QR carries only
   the company's sign-in link and the person still activates from the email.
2. **Apple account:** Push Notifications and App Groups (Phase 3's list) also unlock the Owner Live Activity and widget
   push here. AlarmKit needs no capability, only the usage string.
3. **Minimum iOS:** AlarmKit and widget push need iOS 26; Control Center controls need iOS 18. With iOS 17.0 kept, each
   sits behind an availability guard. Raising the minimum removes the guards. Not blocking.
4. **VoiceOver by hand:** the Accessibility Nutrition Label can't be claimed until Jose (or a tester) completes every
   common task with VoiceOver and at 200% text. The draft lists what to claim and how each was checked.

## Server work: invitation link (Codex, after Jose's yes on option A)

The app is built against this route and reads a missing route (a 404 page) or `qr_unavailable` as "not on yet", so
nothing breaks before it exists. Not built here: it needs a security yes, and part of it changes existing files.

- `POST /api/mobile/v1/owner/team/{employeeId}/invitation/link`, Owner session only, in a new route file. Body
  `{ action: "ISSUE", operationId, expectedEmployeeVersion, expectedInvitationRevision }`, checked like Send invitation.
- Issues the same invitation `issueOrRevokeInvitation` makes (same token type, 168 h, single use, digest stored, the
  open invitation revoked) and the same rate limits (3 per person, 300 overall per 15 minutes), but returns the link
  instead of calling `InvitationDelivery.send`.
- Replies: 200 `{ state: "done", link, expiresAt }`; 409 `{ state: "changed" }`; 429 `{ state: "limited",
  retryAfterSeconds }`; 202 `{ state: "unknown" }`; 503 `{ state: "unavailable", reason: "qr_unavailable" }` while a
  server flag (off by default) is off.
- A replay with the same `operationId` returns `done` with `link: null`: the server never keeps the bearer. The app
  says the code didn't reach the phone and offers a new one, which replaces it.
- Never log the link or the bearer; audit "invitation shown in person" with the actor, as other invitation events.
- **Gap that touches existing files:** the delivery states (PREPARED, PROVIDER_ACCEPTED, UNKNOWN, FAILED) have none
  that truly says "shown in person". A new state needs a migration and changes to the invitation projection and the
  web Team card that reads it. Codex owns that; recording it as PROVIDER_ACCEPTED would be untrue.

## Tests

- Kit: drag maths (snap, clamp, crossing midnight, minimum and maximum length, off-step starts) and the undo state
  (recorded on edit, not on create, cleared by publish and by other writes, version-checked, refused when changed).
- UI (OwnerScheduleUITests stand-in, new Phase 4 tests): drag and resize in EN and ES, the largest text size (list
  fallback), Reduce Motion, refusal, undo; QR sheet with the link hidden from captures. Audit rules as in the existing
  helpers: disabled controls exempt, contrast and text-size readings counted only when a recheck confirms them,
  NOT AUDITED never counted as passed, a failure rerun alone once before it's called real.

## Status

- Plan: `eea6ec334`.
- Drag, resize and undo: Kit `90d14f2e1` (ShiftGridTests 14, ScheduleUndoTests 9), app `0775be39a`.
- Invite by QR code, app side: `83033763b` (InvitationCodeTests 7). Kit total 215 passing. The route above waits on
  Jose's yes and Codex.
- UI tests: wait on a Simulator handed over by the parent session.
