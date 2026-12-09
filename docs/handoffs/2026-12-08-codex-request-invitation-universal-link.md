# Request to Codex: the setup email's link opens the iPhone app (December 8, 2026)

Status: open. Jose approved this as usability proposal P1 on December 8, 2026 ("lets do all of them"). Codex: update
this Status line when done.

Source: branch `claude/ios-phase1` (pushed to `ios-nevora` after tonight's checks). The app side is built and tested
there. This request covers the hosting half only, plus one signing step that needs Jose.

Release sequence (unchanged policy): build and verify on Development with fictional data, Claude and Jose test the
combined backend and UI there, then the exact verified release goes to main only after Jose approves. This request
doesn't authorise a main merge, a production deploy, production data or credentials, new paid services, live charges
or weaker security.

## What the worker sees today, and after

Today a new hire gets the setup email, has to press and hold the link, copy it, open NEVORA, choose "Set up your
account" and paste it. After this change, tapping the link opens NEVORA straight at "Choose a password", with a note
saying the invitation is open.

## What the app already does (Claude, done)

- Accepts the email's existing link exactly as the server writes it today: `https://<company>/activate#proof=…`. No
  change to the link, the email or the activation API.
- Accepts it through `onContinueUserActivity` (universal link) and `onOpenURL`. Only `https` counts in Release, so a
  widget's `nevora://` link can never pose as an invitation.
- Ignores the link when someone is already signed in on the phone.
- The proof stays in memory only. It is never logged, saved or shown.

## What hosting needs (Codex)

1. Serve `/.well-known/apple-app-site-association` on every origin that sends setup emails: the single server origin
   (`NEVORA_BACKEND_ORIGIN`) and, with company hosting, each company host under `NEVORA_PORTAL_DOMAIN`.
   - `Content-Type: application/json`, HTTP 200, no redirect, reachable without signing in, cacheable.
   - Body, with Jose's Apple Team ID in place of `TEAMID`:

     ```json
     {
       "applinks": {
         "details": [
           {
             "appIDs": ["TEAMID.com.velani.nevora.employee.development"],
             "components": [{ "/": "/activate", "comment": "Account setup from the invitation email" }]
           }
         ]
       }
     }
     ```
   - Match `/activate` only. Every other path keeps opening the web.
   - When the production bundle ID is decided, add it to `appIDs`. Don't remove the development one until Jose says so.
2. Keep the `/activate` web page working as it is. People without the app, and people on desktop, still use it.
3. Tell Claude the exact domains you serve it on. The app's associated-domains list must match them.

## What waits on Jose (signing)

The app needs the Associated Domains capability on its App ID, and the entitlement
`com.apple.developer.associated-domains` with `applinks:<each domain>` (a wildcard `applinks:*.<portal domain>` covers
company hosts). Claude didn't add the entitlement tonight. It needs the final domains from Codex, and it changes the
signing of Jose's own device builds, so Jose turns the capability on in his Apple account first.

## How Claude tests it

- Tonight: a Debug-only launch argument stands in for the tap (`-nevora-open-invitation <link>`), with a fictional
  link from the local stand-in server. It checks that setup opens at the password step and that a signed-in phone
  ignores the link.
- On Development, once the file is served and the entitlement is on: tap a fictional invitation email's link on a
  test iPhone and set up a fictional worker.
