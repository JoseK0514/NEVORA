# Clocker setup from the iPhone: screens done, and what's left (December 8, 2026)

Status: open. Items 1 to 4 are for Codex, and item 5 waits on Jose. Codex: update this line and each item when done.

Contract followed: "Clocker setup on iPhone" (section 8 of docs/handoffs/2026-12-08-codex-gap-picks-contracts.md), as
Codex built it on origin/ios-nevora-codex-gap-picks: POST /api/mobile/v1/owner/clocker-devices with exactly
{operationId, locationId, name}. The tablet opens the web's own setup link, `/clocker/{clockerKey}#setup={code}`, built
the same way as src/components/clocker-setup-link.ts.

## What Claude built (UI only, fictional data only)

iPhone (branch ios-nevora, this commit):

- Owner Home: "Set up the Clocker" (the checklist step, and the Needs you row once the checklist is put away) opens a
  sheet in the app instead of sending the Owner to the web.
- Owner More, Manage: "Add a Clocker tablet".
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
  row has New code. A used code says "If the tablet connected, you're all set."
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

1. A mobile route for a new code on an existing tablet (the web's New code). Today an expired or used code on the
   iPhone ends with a link to the web. With a route, the sheet would offer "Get a new code" there.
2. A mobile list of the company's tablets (name, location, state, last seen), so More can show them and their state
   instead of only "Add a Clocker tablet".
3. Please confirm Today's `clockerRegistered` turns true once a tablet is registered (PENDING), not only once it
   connects. The checklist step reads it. The stub models PENDING as registered.
4. Please confirm replaying an operation ID whose code was used or has expired answers 409 `changed`, which the app
   reads as "already used or has expired". The app sends a 202, a dropped connection or a 503 again up to three times
   with the same ID, as the contract allows.

## For Jose

5. Merging Codex's origin/ios-nevora-codex-gap-picks with the UI branches is a combined-branch step, as with open
   shifts and Fill the week. Nothing is merged yet.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.
