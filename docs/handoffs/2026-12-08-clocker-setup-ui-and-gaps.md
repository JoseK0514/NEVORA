# Clocker setup from the iPhone (December 8, 2026)

The four Codex server items are complete on `ios-nevora-codex-gap-picks`. Item 5 has combined the screens and server on that branch. Hosted testing and a physical tablet scan are tracked in the [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release).

Contract followed: "Clocker setup on iPhone" (section 8 of docs/handoffs/2026-12-08-codex-gap-picks-contracts.md), as
Codex built it on origin/ios-nevora-codex-gap-picks: POST /api/mobile/v1/owner/clocker-devices with exactly
{operationId, locationId, name}. The tablet opens the web's own setup link, `/clocker/{clockerKey}#setup={code}`, built
the same way as src/components/clocker-setup-link.ts.

## What Claude built (UI only, fictional data only)

iPhone (branch `ios-nevora`, source commit `aebaf9011`):

- Owner Home: "Set up the Clocker" (the checklist step, and the Needs you row once the checklist is put away) opens a
  sheet in the app instead of sending the Owner to the web.
- Owner More, Manage: "Clocker tablets" opens the inventory. Owners can add a tablet or get a new code for an existing one.
- The sheet, step 1: tablet name ("Only you see this name", 1 to 80 characters) and location. With one location it's
  chosen already; with more, the Owner picks one, since a tablet can't change location later. Nothing is sent until
  both are there.
- Step 2, the code: the QR code the tablet's camera opens, "For {place} · Good until {time}. It works one time.", the
  three steps, the privacy note, and "Show code" for a tablet without a camera. It follows the QR invite's rules: no
  Share or Copy, hidden while the screen is shared or NEVORA isn't in front, and leaving NEVORA, closing the sheet or
  the code's expiry drops it. The code lives only in the sheet; the Kit's ticket prints "redacted" for both the link
  and the code.
- After leaving NEVORA, the sheet says the code left the screen and offers "Show the code again": the same request
  (same operation ID, name and place) replays the same code while it's good.
- Expired, or used (409 changed): the sheet says so, and "Open Clocker tablets" opens the web page, where the tablet's
  row has New code. A used code says "If the tablet connected, you can use it now."
- One operation ID per name and place. An unknown answer (202), a dropped connection or 503 is sent again up to three
  times with the same ID; a changed name or place, or a 409, starts a new ID. Offline, denied, invalid and unavailable
  each have their own words; "We couldn't confirm the tablet was added. Try again: it won't add a second one."
- Closing the sheet after a tablet was added reads Today again, so the checklist step turns done.
- English and Puerto Rico Spanish, using the web's Clocker words ("Tabletas de Clocker", "localidad", "Obtener
  código").
- Spanish times end in "p. m.", so a sentence ending in a time read "p. m..". Fixed for this sheet, the reset code
  ("Sirve hasta las…"), and Find cover's "Sent at" and "You can ask again at" lines.
- At the largest text sizes, "Hidden while your screen is shared…" spilled out of its square and over the place name
  below. The square now grows with the text, here and on the QR invite.

Web (branch claude/clocker-offline-web, commit ba9cd541b, local only, not pushed; Jose decides when web branches move):

- The Clocker tablets page already had this flow. Checked at 320 and 390 px and desktop in both languages with
  fictional data: no overflow, 44 px targets, the same words as the iPhone.
- Fixed the same "p. m.." in the Spanish ticket line ("Válido hasta 8 dic, 3:51 p. m. Sirve una sola vez.").

Checks run:

- Kit tests: 309 pass, 7 of them new for Clocker setup (exact body keys and a lowercase ID, the link's encoding, the
  redacted description, retries with the same ID, a new ID after a change or a 409, a missing code, refusals, bad
  names and offline sending nothing).
- The app build.
- iPhone UI tests against a fictional stub: English (form, field errors, the code shown and then dropped by leaving
  NEVORA, shown again, used, Home's step done, offline, denied, a code that didn't arrive, a code that expires on
  screen), the ticket's layout, and Spanish at the largest text size, with Apple's accessibility audit on every state.
  While a real code shows, the tests only read; the app leaves the foreground before any assertion, screenshot or
  audit. The layout runs keep the code hidden with a debug-only launch flag.
- Web: 285 Clocker tests (the copy test has the new Spanish case), tsc and oxlint pass.

Not run: VoiceOver by hand, a real tablet scanning a real code, and the real server (no combined build yet).

## For Codex (server and data)

1. **Replacement code.** Owner `POST /api/mobile/v1/owner/clocker-devices/{deviceId}/rotate` accepts exactly
   `{operationId,expectedVersion}`. It returns the existing setup ticket format. Use the tablet version from the current
   list or the create response. The command replaces the prior code or active credential on the same tablet. Repeating
   the operation with the original version reuses the same underlying one-use ticket and expiry. In isolated hosting the
   ticket can be sealed again for its company. A consumed, expired, superseded, or conflicting operation returns
   HTTP 409 `{apiVersion:1,state:"changed",reason:"conflict"}`. Retry an uncertain reply using the original inputs.
2. **Tablet list.** Owner `GET /api/mobile/v1/owner/clocker-devices` returns
   `{apiVersion:1,state:"ready",devices:[...]}`. Each row has `id`, `name`, `locationId`, `locationName`, `version`,
   `signInMode`, `state`, `lastSeenAt`, and `enrollmentExpiresAt`. The last two fields are UTC ISO 8601 strings or null.
   The list includes the company's pending, active, expired, revoked, and legacy unregistered rows. The response uses
   native bearer authorization and private, no-store headers. Setup codes and credentials are excluded.
3. **Today registration.** Owner Today sets `clockerRegistered` and the matching setup count as soon as the company has
   an active tablet or a pending tablet with a usable code at an active location. Expired, revoked, and unregistered
   tablets do not satisfy the check.
4. **Create replay.** The existing create POST replays the same usable ticket for the same operation and returns HTTP 409
   `changed` once it has been redeemed or expired. The owned PostgreSQL tests verify both cases through the native route.

## Combined follow-up

5. The iPhone inventory now uses the private tablet list and versioned replacement-code endpoints. The Owner confirms when a new code would disconnect an active tablet. An uncertain replacement uses the same operation ID and reviewed version. A signed simulator test against a fictional server opened the inventory, replaced an expired tablet’s code, verified the submitted version, and saw the tablet awaiting setup. The earlier ticket was hidden throughout that test. The [Combined Development release](2026-12-08-codex-request-gap-picks.md#combined-development-release) tracks real tablet enrollment.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.

## Server verification

- Owned PostgreSQL exercised the native route handlers with real bearer verification. Coverage includes pending
  registration, expired and redeemed code replies, the tablet list, replacement-code replay, version conflicts,
  authenticated state changes, and separate company databases with workspace-bound tickets.
- The Clocker device suite exercised real row locks, concurrent operations, transaction rollback, and the existing web
  commands with fictional data.
