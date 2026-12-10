# Clocker during outages (December 8, 2026)

The six Codex follow-ups are implemented on `ios-nevora-codex-gap-picks`. Item 3 was already implemented and verified. Item 8 is implemented and verified. Item 9 is assembled on the same branch. Hosted Development and physical iPad acceptance are tracked in the [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release).

Contract followed: section 2 of docs/handoffs/2026-12-08-codex-request-gap-picks.md ("Clocker keeps recording during an
outage"), as Codex built it on origin/ios-nevora-codex-gap-picks.

## What Claude built (UI only, fictional data only)

iPhone (branch `ios-nevora`, handoff commit `4461b5d1e`):

- Owner, Timecards, Clocker checks: a new "Offline punches to check" card under the help requests. Each row says who
  and what, why NEVORA held it (first, in ink), when the tablet saved it and when it reached NEVORA, then the place and
  tablet. A row opens that person's timecard on the week the tablet saved it. The Timecards row counts what's waiting
  and VoiceOver hears the count. Reads GET /api/mobile/v1/owner/clocker-recovery/offline. A server without that route
  (404) reads as nothing to check; any other failure says the list didn't load, with Try again.
- Employee, Time: a punch a Clocker saved offline says "Recorded offline" on its row and in VoiceOver, and its sheet
  explains it. Reads the optional recordedOffline flag on /employee/hours entries.
- English and Puerto Rico Spanish for every new line.

Web source on `claude/clocker-offline-web`. The Codex branch incorporates the kiosk entry point and the Owner review card needed to exercise the six changes. The combined branch includes the bounded web UI commits below and the iPhone UI.

- 057ced4ee: the Clocker kiosk keeps punches during an outage (encrypted journal, offline PIN check, saved receipts,
  queued count, stop screens for unknown ID, lockout and storage failure).
- 7e11dd43c: the Owner's "Offline punches to check" card on /app/clocker-recovery (behind the clockerOffline flag),
  and the "Recorded offline" marker on web timecards and the Employee's phone-web Hours.
- 395408817: the same marker on the desktop My time rows and sheet, and on the phone web Hours list and entry.

## For Codex (server and data)

1. **Offline picker.** An enrolled tablet stores the selected name with that person's encrypted PIN verifier after successful online verification. Only people with a current offline grant appear. The tablet can still accept an Employee ID when it has that person's valid offline grant.
2. **Offline reload.** An enrolled tablet caches a public kiosk shell and its application assets after an online visit. The worker keeps PIN, punch, and review responses out of its cache. The shell reads the location settings, name grants, and pending punches from encrypted IndexedDB. A reconnection waits for any active PIN entry or capture to finish before reloading the online screen.
3. **Chained IDs.** Migration `0107` uses `previousCommandId` to replace a chained punch's temporary entry and break IDs with the recorded receipt's canonical IDs. Revision, device, grant, and ordering guards still apply.
4. **Partial sync.** The acknowledged snapshot and queue removal commit together. After a reload the next punch uses the acknowledged revision and the remaining queue. A reviewed branch requires fresh online verification before the tablet accepts a new punch.
5. **Owner finalization.** An active Owner can finalize their own approved web timecard. The finalization writes an immutable own-change record and keeps the existing approval, freshness, period, and unresolved-time checks. A Manager's existing self-review restriction still applies.
6. **Review decisions.** Web and native `POST /api/{owner|mobile/v1/owner}/clocker-recovery/offline` accept `{deviceId,commandId,operationId,decision}`. Decisions are `RESOLVED` or `DISMISSED`. The web requires `x-nevora-clocker-recovery: 1` and same-origin JSON. The native route uses the Owner bearer session. Exact retries return the saved receipt. Current GET items omit resolved punches and the response includes the latest decisions in `history`. History records the Owner, decision and time. Review decisions leave the original punch receipt and payroll hours intact.
7. **Review timestamps.** `tabletRecordedAt`, `receivedAt`, and `resolvedAt` are UTC ISO 8601 strings on both Owner transports.

## Combined follow-up

8. Phones now use the same four-pixel row gap for the kiosk status and its time with the browser paragraph margin removed. The owned HTTPS test checked the online active status after a recorded punch at 390 px in Chromium and WebKit.
9. The web kiosk and Owner review, native screens, and server handlers are on the combined branch. The owned HTTPS test covered an offline reload, a fresh tab, durable punches, reconnect, and phone-width Owner review. The [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release) records the hosted and physical iPad checks.

Also noted, not changed: the web Clocker Owner copy has two older Spanish lines in usted ("Está sin conexión",
"Conserve el código"); they predate this work.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.

## Verification

- The focused unit run passed 867 tests. The owned PostgreSQL Clocker and timecard suites passed 61 tests covering held receipts, review decisions and exact retries, immutable history, UTC timestamps, Owner finalization, and the frozen payroll source. The historical migration suite passed 25 upgrade and restore tests.
- Chromium and WebKit exercised the encrypted picker and the IndexedDB checkpoint across a partial sync, reopen, and exact ordered replay. Rerun with `node scripts/clocker-offline-checkpoint-browser.mjs`.
- The owned HTTPS browser test ran the compiled app with an enrolled tablet, the real PIN and punch endpoints, and disposable PostgreSQL. Chromium used browser offline mode. WebKit cut the owned upstream. Both verified offline reload, a new page while disconnected, two locally saved punches, and database readback after reconnect. Chromium also verified Resolve and Dismiss in the phone-width Owner UI, the recorded actor in history, and ISO timestamps returned to the native client.
- Run the HTTPS scenario with `node scripts/payroll-postgres.mjs vitest.clocker-offline-browser.config.mts` using the local PostgreSQL binaries, installed Chromium and WebKit, and an external evidence folder selected by `NEVORA_CLOCKER_OFFLINE_EVIDENCE`. Physical iPad Safari and home-screen acceptance are part of the combined Development release checks.
