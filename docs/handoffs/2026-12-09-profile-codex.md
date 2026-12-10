# Profile page (iPhone, Owner and Employee): what Codex needs to check

December 9, 2026. From Claude (UI). Branch `claude/ios-phase1`, pushed to `ios-nevora` once the overnight run passes.

## What changed in the app

Tapping your name at the top of More now opens **Profile**. It holds your name, Employee ID (with Copy), locations,
sign-in email, phone, Change password, Face ID, Sign out and Delete my account. More keeps work settings and help.

- Employees can't change their name. Profile says "Ask your manager or Owner to change your name."
- The Owner's Name row opens their own page in Team, which already edits first and last name through
  `POST /api/mobile/v1/owner/team/{id}`.
- When the Owner edits their **own** record in Team, the app now shows the email read-only, with "Change your sign-in
  email on Profile." Profile changes it through `POST /api/mobile/v1/owner/account/email`, which asks for the current
  password. The form still sends the unchanged email back in the body, as before.

No API contract changed. The app calls no new endpoints.

## Ask 1 (security, should fix before production)

The UI no longer offers this, but the server may still let an Owner change **their own** sign-in email through
`POST /api/mobile/v1/owner/team/{self}`, skipping the password re-entry that `/owner/account/email` requires. A stolen,
unlocked session could then take over the account. Please check, and if so:

- reject an email change on the caller's own record from `/owner/team/{id}` (for example `400 invalid` with a reason
  such as `use_account_email`), or ignore that field for self;
- keep accepting the request when the email sent equals the stored one, since the app sends it back unchanged.

Tell Claude the reason string if you add one, so the app can show the right words.

## Ask 2 (decision for Jose, no work yet)

Should an Owner change their own name directly on Profile instead of going through Team? Today it is one extra tap
and reuses a tested form. A direct edit would need an endpoint for the Owner's own name (or confirmation that
`/owner/team/{self}` is the intended one). Claude recommends leaving it as is for the first release.

## Release sequence

1. Development with fictional data: Codex checks Ask 1 on Development, Claude reruns the Profile UI tests against it.
2. Combined test of backend and app on Development.
3. Jose approves the move to main and production. TestFlight upload is Jose's call.

## Evidence

UI tests on stand-in servers with fictional data (Simulator, iPhone 17 Pro, iOS 26):
`ProfileUITests/test7ProfileFromMore`, `test8ProfileSpanishLargestText`, `TeamTabUITests/test3OwnerProfileAndName`,
`test4OwnerProfileSpanishLargestText`. The live Development fixture (`FirstFlowUITests`) was not run overnight.
