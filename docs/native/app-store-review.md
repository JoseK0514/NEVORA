# NEVORA iPhone app: App Store review readiness

Prepared Dec 6, 2026 for the first submission of the SwiftUI app in `native/ios-employee` (Owner and Employee). This
page keeps the App Privacy answers, the review notes and the guideline checks in one place. Submitting, creating App
Store Connect records and creating demo accounts stay with Jose.

## App Privacy answers (App Store Connect)

These match `App/Resources/PrivacyInfo.xcprivacy`. Every type is linked to the person's NEVORA account, used only for
app functionality, and never used for tracking. The app has no ads, no analytics SDK and no third-party SDKs.

| Data type | What the app sends | When |
|---|---|---|
| Email address | The Owner's email | Starting a free trial |
| Name | The Owner's name and business name | Starting a free trial |
| Phone number | The Owner's mobile number | Starting a free trial |
| User ID | The employee ID | Signing in |
| Other user content | Reasons and hours in requests, notes on decisions | Sending a request or deciding one |
| Purchase history | Apple's signed App Store transaction | An Owner subscribes, renews or restores |
| Device ID | This iPhone's push token | A person turns on notifications |
| Health and Fitness | An Employee may choose Illness as the reason in Can't work and write optional details. The screen says the manager sees them and that medical details aren't needed. | Sending Can't work with Illness |

Health was added Dec 10, 2026 to match the manifest (`NSPrivacyCollectedDataTypeHealth`, linked, not tracking, app
functionality). In App Store Connect, answer App Privacy with Health and Fitness under "Data linked to you".

Data not collected: location, contacts, photos, financial info (Apple handles payment), browsing history,
diagnostics, crash data.

## Guideline checks

| Guideline | Where the app meets it |
|---|---|
| 3.1.1 In-app purchase | Plans are App Store subscriptions (`PlanView.swift`). The app never links to paying on the web; a company billed outside the App Store sees that it is, with nothing to buy. |
| 3.1.2 Subscriptions | Price per month from the App Store, the renewal and cancellation terms above Subscribe, Terms of Use and Privacy Policy links, Restore purchases, Manage subscription. |
| 5.1.1(v) Account deletion | More › Delete my account, including closing the company or making someone else Owner. |
| 5.1.1 Permission timing | Notifications are asked after a sentence on what they are for (Schedule for Employees, Home for Owners), never at launch. |
| 4.2 Minimum functionality | Native screens for Home, Team, requests, schedule, time, notifications, plans and account. |
| 4.8 Login services | No third-party or social sign-in, so Sign in with Apple isn't required. |
| 2.1 Completeness | Demo accounts below. Before submitting, open every external link on the build under review. |

## Signing the public distribution build

For a public archive, set `NEVORA_MAIN_ENTITLEMENTS=Configuration/NevoraEmployee-AppStore.entitlements`,
`NEVORA_BACKEND_ORIGIN=https://signup.nevora.team`, `NEVORA_PORTAL_DOMAIN=portal.nevora.team`,
`NEVORA_APPLICATION_BUNDLE_ID=com.velani.nevora`, and `NEVORA_APS_ENVIRONMENT=production`.
Use the same entitlement file if signing a locally built unsigned archive.
After export, inspect the main app with `codesign -d --xml --entitlements - NEVORA.app`.
The associated domains should be `signup.nevora.team`, `portal.nevora.team`, and `*.portal.nevora.team`.
The default setting selects the Development and QA domains.

## Review notes (draft for App Store Connect)

> NEVORA schedules hourly teams. Two roles use this app: the Owner, who runs the company, and Employees, who see their
> schedule and send requests. Managers use NEVORA on the web, and the shared tablet where employees clock in runs in
> Safari, so neither is part of this app.
>
> Demo Owner (company in its free trial): workplace `<demo workplace>`, employee ID `<id>`, password in the
> credentials field. Demo Employee in the same company: employee ID `<id>`.
>
> Subscriptions: in More › Plan, the Owner picks a plan sized to the team: Small for up to 30 employees, Team for up
> to 50, the Owner not counted. The demo company's team fits both plans.
>
> Notifications: the app asks after the Employee opens Schedule or on the Owner's Home. (Update this line once
> delivery is on; today the app only registers the device.)

## Still needed before submission

1. **Demo accounts (Jose).** A demo company on development, in its trial, with one Owner and one Employee and a
   published week. Creating them needs Jose's go-ahead; the values above stay placeholders until then.
2. **App Store Connect (Jose).** The subscription group with `<bundle>.plan.small` and `.team` at $19 and $29 a
   month, the same as on the web; the App Store Server Notifications URL; the App Privacy answers above; screenshots.
3. **Push (Jose, then Codex).** Push Notifications on for the app ID, `aps-environment` added to
   `Configuration/NevoraEmployee.entitlements`, and the `NATIVE_PUSH_*` settings on development.
4. **Signed build on Jose's iPhone.** Archive with the team's signing, then TestFlight.
5. **Still on the web by design, said plainly in the app:** building and publishing the schedule (Owner Home's "On
   the web" card, Phase 1 brings it into the app), decided request history, and adding a Clocker tablet.
