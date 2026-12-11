# iPhone Release URL handoff

The changes start from iPhone candidate `41433454403e265cb88be74751702010621b90a1`. The Release configuration packages the public app ID `com.velani.nevora` against the fictional iOS QA signup platform at `https://signup-ios-qa.nevora.team` and company portals under `portal-ios-qa.nevora.team`. The Release associated domains list the signup host and the two existing QA company hosts. A signing team is supplied at archive time.

| Mail action | Host and path | Native destination |
| --- | --- | --- |
| Verify a signup | `signup-ios-qa.nevora.team/onboarding/verify` | Email confirmation. Continue submits the proof, and success opens business details. |
| Activate an employee | QA company portal, `/activate` | Choose a password. |
| Reset a password | Issuing company portal, `/reset-access` | Choose a new password. A successful reset selects the issuing workplace for sign-in. |

The web pages remain available for users without the app. The existing Development invitation association stays in place. The upgrade uses the public application identifier as a separate listing so the installed Development build continues to receive only activation links.

## Verification

- The unsigned iPhone Release build succeeded. Its app and notification service both contain the QA signup URL and portal domain. The app, widgets and notification service have the Release bundle IDs.
- All 400 Swift package tests passed. Four iPhone 17 Simulator tests passed with a fictional loopback signup fixture. These drove the native URL handler, verified all three destinations and checked that a foreign host leaves sign-in visible. The fixture recorded one verification POST after Continue.
- All 38 targeted TypeScript tests passed, including seven association tests. HTTP checks against local Next.js returned JSON for the signup and company host variants with the expected paths. The endpoint chooses by the incoming Host because the framework may supply a listener address in the request URL.
- The public QA signup and both company hosts returned HTTP 200 JSON directly on December 10. Each still listed the Development app ID with `/activate` only. The available Vercel connection could not locate the QA project. The current QA signup admission and provisioning schedule remain closed under the [signup QA handoff](2026-12-09-ios-signup-qa-acceptance.md).

## Hosted acceptance

Deploy the association change onto the currently pinned QA backend source. The server change can be cherry-picked independently from the native change. In that QA deployment, keep the existing `NEVORA_IOS_INVITATION_APP_ID`, set `NEVORA_IOS_ACCOUNT_LINK_APP_ID=N3J53VF587.com.velani.nevora`, and confirm `NEVORA_SIGNUP_ORIGIN=https://signup-ios-qa.nevora.team`. Verify the configured team prefix against the signed Release archive. If the association needs to be rolled back, remove `NEVORA_IOS_ACCOUNT_LINK_APP_ID` to return to the legacy invitation entry, and account for Apple CDN caching when checking the result.

Check `/.well-known/apple-app-site-association` on the signup host and both company aliases. Each should serve direct HTTPS 200 JSON with the correct Release paths. Check that Apple's CDN serves the same association, then tap each link from Mail on a signed iPhone QA build using approved fictional accounts and a mail sink. Rehearsing the full signup flow also requires the separately controlled QA signup service. TestFlight remains on hold.
