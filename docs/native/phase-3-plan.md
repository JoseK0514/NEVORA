# iPhone Phase 3: the native layer, build plan

December 7, 2026. Branch `claude/ios-phase3` from `claude/ios-phase1` at `17c2de270` (Phases 1 and 2 merged), worktree
`.claude/worktrees/ios-phase3`. Scope is the roadmap's "Phase 3: the native layer" (`docs/native/ios-app-roadmap.md`).
This file is not the older `phase-3-status.md`, which tracks the Capacitor and Android work.

## Release sequence (unchanged policy)

Build and verify locally on fictional data, then Codex verifies, then hosted QA on a Vercel Preview with a capped budget
Jose sees first, then Development acceptance, then Jose approves the exact build before any main merge, production
promotion or App Store submission. Nothing in this phase is pushed, merged to main or deployed without Jose's yes. No
production credentials, customer data, paid activation or live charges.

## What we're building, in one paragraph

One shared data layer (a small, pay-free "glance" snapshot in the App Group container) feeds every surface outside
the app: widgets, Siri answers, Spotlight and Shortcuts. The app writes it whenever it reads Home, Today, Requests or
Time, and the server wakes the app with a silent push when something the snapshot shows has changed. The Employee's
"On shift" Live Activity starts from a server push when the Clocker records the clock-in, so it works without the app
open and without location permission. Owners can approve a request from the notification banner after unlocking.
Face ID reopens the app; the NEVORA password stays the fallback. Jose judges the Liquid Glass chrome from before and
after screenshots.

## Targets

| Target | Bundle ID (development) | Contains | New |
|---|---|---|---|
| `NEVORA` (app) | `com.velani.nevora.employee.development` | Screens, App Intents, App Shortcuts, notification actions, Face ID lock, Live Activity token reporting | changed |
| `NevoraWidgets` (widget extension) | `….development.widgets` | Next shift, On now, Needs you, the On shift Live Activity UI | yes |
| `NevoraNotificationService` (notification service extension) | `….development.notification-service` | Fetches the short request preview for the Owner's banner and adds the Approve category | yes, step 4 |
| `NevoraEmployeeKit` (Swift package) | — | Snapshot model, timeline maths, On shift state, name shortening, snapshot store, tests | changed |

Folders (Xcode synchronized groups, so new files need no project regeneration):

- `Widgets/`: the widget extension's own code, string catalog, small asset catalog (copies of the Phosphor icons the
  widgets use) and Info.plist.
- `Shared/`: compiled into both the app and the widget extension. Holds the Live Activity attributes (both processes must
  share the type), the Inter font (moved from `App/Resources/Fonts`), and the widget tokens.
- `generate-project.py` gains the widget target, its embed phase, the shared folder and the scheme entry.

Minimum iOS 18 (Jose, December 7; on `claude/ios-phase1` at `51f4d6a7c`). Push-to-start and accented rendering need no
`#available` guards; only iOS 26 checks remain.

## The shared data layer: the glance snapshot

`Kit/Sources/NevoraEmployeeKit/Glance/`:

- `GlanceSnapshot` (version 1): who it belongs to (employee ID and role), when it was read (`observedAt`), the company
  time zone, and one of two bodies.
  - Employee: the current shift (if any) and up to three upcoming published shifts (start, end, location, position;
    approved can't-work shifts left out), the open punch if clocked in (start, break state, location), and the count of
    things that need the person (required Home attention items).
  - Owner: today's counts (scheduled, clocked in, not clocked in), up to six people on now (short name such as
    "Ana R.", location, since, on break), and waiting counts per request kind. A kind the server couldn't read is
    `nil` ("—" on screen), never 0.
- No pay field exists in the model. A test encodes a full snapshot and fails if any key mentions pay, wage, rate,
  salary or amount. Addresses, phone numbers, emails, notes and request reasons are not in it either.
- Pure functions, unit tested: `GlanceSnapshot.employee(home:hours:…)` and `.owner(today:requests:…)` build it from the
  API models; `GlanceTimeline.moments(from:now:)` gives the widget its entries (each shift's start and end, so the
  widget moves to the next shift on its own); `GlanceSnapshot.freshness(now:)` says fresh, aging or stale per body
  (Employee shifts stay useful for 24 h; the Owner's On now ages after 15 min and is stale after 2 h, when the widget
  stops listing names and asks to open NEVORA); `GlanceName.short` turns "Ana Rivera Díaz" into "Ana R." (particles
  such as "de la" skipped).
- `GlanceStore` protocol with `AppGroupGlanceStore` (one JSON file in the App Group container, written atomically with
  `completeUntilFirstUserAuthentication` protection so widgets can read it after the first unlock) and
  `MemoryGlanceStore` for tests. A newer version, an unreadable file or a missing App Group reads as "no snapshot".

Who writes it: the app, after each successful read of Home, Hours now, Owner Today and Owner Requests (one place:
a `GlanceWriter` the stores call), then `WidgetCenter.reloadTimelines(ofKind:)` for the kinds that changed. Sign-out,
session end, password change, account deletion and company closure clear it and reload every widget, so nothing from
the last person stays on the Home Screen.

Who refreshes it when the app isn't open: a silent push (`content-available`, priority 5) from the server tells the app
to refresh the snapshot (see "Server work"), and a `BGAppRefreshTask` every few hours is the backstop. Apple throttles
both, so the widgets always show when the data was read. The widget extension never calls the network and never holds
the session token.

## Feature shapes

### 1. App Intents and App Shortcuts (Owner and Employee)

Defined in the app target (they run in the app's process, which has the session). Phrases in English and Puerto Rico
Spanish through the App Shortcuts string catalog, checked with real employees before release.

| Intent | Who | What it does | Phrases (EN · ES) |
|---|---|---|---|
| `NextShiftIntent` | Employee | Answers with the next shift (day, time, location) and shows a small snippet. Refreshes from the server when online, else answers from the snapshot with "As of 8:02 AM". | "Next shift in NEVORA", "When do I work next in NEVORA" · "Próximo turno en NEVORA", "Cuándo trabajo en NEVORA" |
| `WhoIsOnIntent` | Owner | "3 people are on now: Ana R., Luis O. and Rosa D." from Today; more than six becomes a count. | "Who's on now in NEVORA" · "Quién está en turno en NEVORA" |
| `ApproveRequestIntent` | Owner | Takes a request (an `OwnerRequestEntity` from the waiting list), shows it, asks for confirmation, then sends the same decision the Requests screen sends, with an operation ID. Requires an unlocked device (`authenticationPolicy = .requiresAuthentication`). Only requests the server marks approvable with no warning; anything else answers "Open NEVORA to review this request." | "Approve requests in NEVORA" · "Aprobar solicitudes en NEVORA" |
| `OpenRequestsIntent` | Owner | Opens Requests. | "Show requests in NEVORA" · "Ver solicitudes en NEVORA" |
| `AskForTimeOffIntent` | Employee | Opens the time-off sheet, optionally with start and end dates filled. Never sends on its own: the person checks the conflicts and sends in the app. | "Ask for time off in NEVORA" · "Pedir días libres en NEVORA" |

Spotlight: `OwnerRequestEntity` and a `ShiftEntity` are indexed as App Entities so "next shift" and waiting requests
show in Spotlight. A signed-out phone or the wrong role answers "Sign in to NEVORA first." or "This is for Owners."
without opening anything. Opening intents set a pending route (`IntentRoute`) that `RootView` reads on launch
(wired after the Remember me branch merges, see Face ID).

### 2. Widgets

All three use Inter, the Direction B tokens and Phosphor icons. Light only on the Home Screen; tinted and clear modes on
iOS 26 use `widgetRenderingMode`: in `.accented` the teal fill becomes the accent group and text keeps full contrast,
icons use `widgetAccentable()`, and photos or gradients are never used. Every widget shows "Updated 8:02 AM" when the
data is aging, and a stale or missing snapshot shows "Open NEVORA to update" with no old facts.

| Widget | Families | Content | Tap |
|---|---|---|---|
| Next shift (Employee) | small, medium, Lock Screen rectangular, inline, circular | Small: "Next shift", day, time range, location; during a shift "On shift until 4:00 PM". Medium adds the following shift and the countdown ("Starts in 2 h 15 min", computed live with `Text(date, style: .relative)`). Lock Screen: day and time only; the location is `privacySensitive()`. | Schedule, that day |
| On now (Owner) | small, medium, Lock Screen circular | Count on now and of not clocked in; medium lists up to four short names with location. Lock Screen shows the count only, never names. | Home (Today) |
| Needs you (Owner) | small, Lock Screen rectangular, inline | Waiting count and the kinds ("2 time off · 1 time fix"). No names or reasons. | Requests |

No pay amounts on any widget or the Lock Screen, ever. VoiceOver labels are full sentences ("Next shift Tuesday,
8:00 AM to 4:00 PM at Calle Loíza"). Large accessibility sizes switch small widgets to the time and day only.

### 3. Live Activity "On shift" (Employee)

- **Start:** the server sends a push-to-start Live Activity push when the Clocker records the person's clock-in. The app
  registers its push-to-start token (`Activity<OnShiftAttributes>.pushToStartTokenUpdates`) at sign-in and
  whenever iOS rotates it. iOS wakes the app briefly when the activity starts; the app then reports that activity's
  own update token (`pushTokenUpdates`).
- **Content:** attributes are the location name and the time entry ID; the content state is the phase (working, on
  break, ended), clock-in time, completed break seconds, break start and name, and at the end the clock-out time and
  total worked. Timers count on the device (`Text(timerInterval:)`), so a break needs one push at its start and one
  at its end, not a push per minute.
- **Updates:** break start, break end and clock-out come from the same punch event. Clock-out sends the end event with
  the final total and `dismissal-date` 15 minutes later.
- **Layouts:** Lock Screen banner (location, "On shift since 8:02 AM", the worked timer, the break timer during a
  break), Dynamic Island compact (Phosphor clock and the timer), minimal (the clock icon), expanded (location, start,
  timer, break line). Tap opens Time.
- **Limits:** iOS keeps a Live Activity active for up to 8 hours and on the Lock Screen up to 4 hours after it ends.
  For a shift longer than 8 hours the server sets `stale-date` at the 8-hour mark and the layout reads "Still on shift
  since 8:02 AM. Open NEVORA for your hours." Confirm the limit against Apple's documentation at build time.
- **Wire format:** the content state's times are Unix seconds (`{"phase":"working","clockedInAt":1796642520,
  "breakSeconds":0}`), because ActivityKit decodes pushes with a plain `JSONDecoder`, whose default reads a `Date` as
  seconds since 2001. Kit's `OnShiftState` documents the three shapes and a test decodes them with a plain decoder.
- **Never:** pay, the punch photo, PINs, location coordinates or any location permission. No buttons that punch:
  punches stay on the Clocker. A person can turn the Live Activity off in More (and iOS lets them in Settings); off
  means the app deletes its tokens on the server.

### 4. Approve from the notification banner (Owner)

- Server notifications keep today's generic, content-free APNs payload ("Open NEVORA.") and add `mutable-content: 1`
  for Owner request notifications.
- The notification service extension reads the notification ID, asks the server for a short preview over the Owner's
  session, and rewrites the banner: "Time off · Ana R. · Fri, Dec 12 – Mon, Dec 15" · "Días libres · Ana R. · vie,
  12 dic – lun, 15 dic". No reason, note, balance or pay. It sets the category `OWNER_REQUEST` only after a good
  preview; without one the banner stays generic and has no Approve button.
- Category actions: **Approve** (`.authenticationRequired`, runs in the background) and **Review** (opens the request).
  No Decline from a banner: declining affects someone and may need a note, so it stays in the app.
- Approve sends the same decision as the Requests screen, with an operation ID made once per tap so a retry can't
  approve twice. A local notification states the outcome ("Time off approved for Ana R." · "Días libres aprobados para
  Ana R.") or the server's reason with a Review button. Lock Screen previews use a hidden-preview placeholder
  ("1 request to review").

### 5. Face ID to reopen (Owner and Employee)

Built on top of the Remember me branch (`claude/ios-remember-me-time`), so `SignInView.swift` is not edited until that
branch is merged into `claude/ios-phase1`.

- A switch in More › Account: "Open with Face ID" · "Abrir con Face ID", off by default, offered only when the device has
  biometrics enrolled.
- When on: a lock cover (canvas, NEVORA wordmark, "Open with Face ID" button) covers the content on cold launch and
  when the app returns after 2 minutes or more in the background. The app-switcher snapshot always shows the cover's
  blank state, so no data shows in the switcher.
- Fallback: "Use password instead" · "Usar contraseña" ends this phone's session and goes to sign-in with the remembered
  ID filled (Remember me). We use biometrics only (`deviceOwnerAuthenticationWithBiometrics`), not the device passcode,
  so the fallback is the NEVORA password as the roadmap says.
- If the enrolled faces change (`evaluatedPolicyDomainState` differs), the switch turns off and the person signs in with
  the password once.
- This is a privacy lock on the screen. The session token stays readable after first unlock because background
  refreshes and Live Activity tokens need it. We say exactly that in Help, never "your account is protected by Face ID".
- `NSFaceIDUsageDescription`: "NEVORA uses Face ID to open the app on this iPhone." · "NEVORA usa Face ID para abrir la
  app en este iPhone."

### 6. Liquid Glass chrome pass

Jose's direction (December 7): Liquid Glass only on system chrome (tab bar, toolbars, sheets), never custom glass on
cards or tiles. Teal stays in content; the band stays as it is.

What the code shows (December 7): NEVORA already uses only system chrome (`TabView`, `.toolbar`, `.sheet`), with no
custom tab bar background and no `UIDesignRequiresCompatibility` opt-out. Built with the iOS 26 SDK, that chrome is
already Liquid Glass, as the Phase 3 screenshots show, and no card or tile has custom glass. So no runtime switch and no
glass code are needed. The decision is whether to ship the system look or opt out with `UIDesignRequiresCompatibility`,
which Apple describes as temporary. Recommendation: ship the system look.

Output: before (a scratch build with `UIDesignRequiresCompatibility` set in its Info.plist only) and after (the build as
it is) screenshots of Home, Schedule, Requests and one sheet for each role, in English and Spanish, at default and
largest text, with Reduce Transparency checked once. Jose decides. Nothing in the repository changes unless he opts out,
in which case the generator adds the key.

## Entitlements and Info.plist

| Item | Where | Notes |
|---|---|---|
| `aps-environment` | app | Push Notifications. Also unblocks Phase 0B push on a signed build. |
| `com.apple.security.application-groups`: `group.com.velani.nevora.employee.development` (production: without `.development`) | app, widgets, notification service | The glance snapshot. |
| `keychain-access-groups`: the app's own `$(AppIdentifierPrefix)$(PRODUCT_BUNDLE_IDENTIFIER)` first, then `$(AppIdentifierPrefix)<bundle>.shared` | app; notification service (shared only) | Only for the banner preview: the app copies the Owner's session into the shared group. The app's own group comes first, so items saved without a group stay where they were. Named per bundle, so a development build never reads a release build's session. `NEVORASharedKeychainGroup` in both Info.plists names it. |
| `NSSupportsLiveActivities` = YES | app Info.plist | |
| `NSFaceIDUsageDescription` | app Info.plist | Both languages through `InfoPlist.xcstrings`. |
| `UIBackgroundModes`: `remote-notification`, `fetch` | app Info.plist | Silent snapshot refresh and the backstop refresh. |
| `BGTaskSchedulerPermittedIdentifiers`: `com.velani.nevora.glance-refresh` | app Info.plist | |
| `NSExtension` (widgetkit-extension, usernotifications.service) | extension Info.plists | Generated by `generate-project.py`. |

App Intents and App Shortcuts need no Siri entitlement.

The entitlements files are generated and wired on `claude/ios-phase3` (Jose's decision, December 7):
`Configuration/NevoraEmployee.entitlements`, `NevoraWidgets.entitlements`, `NevoraNotificationService.entitlements`.
Nothing has been signed or changed on the Apple account. Jose signs into Xcode with automatic signing first; the first
device build after that registers the App Group, Keychain Sharing and Push on the App IDs. Simulator builds
(`CODE_SIGN_IDENTITY=-`) and CI (`CODE_SIGNING_ALLOWED=NO`) don't contact Apple.

`aps-environment` is `development` in the committed file. The TestFlight and App Store export must carry `production`,
and the server's APNs environment must match the build that registered the token (sandbox for development builds,
production for TestFlight and App Store). Both are checked when Jose signs in and the first archive is made.

## Server work

Codex owns the backend and hosting, so this section is a spec for Codex unless the parent reassigns it. Every addition
is behind a flag that is off by default. No existing route, table or payload changes meaning. Migrations are described
here only; none is written until the parent confirms this plan. Next free number after `0104`.

### Tables (one migration, `0105_native_live_activity_and_glance.sql`)

1. `native_live_activity_tokens`: `id uuid`, `workspace_id`, `employee_id` (cascade), `installation_id` (references
   `native_push_installations`, cascade), `kind` (`push_to_start` | `activity`), `time_entry_id` (only for `activity`),
   `token_fingerprint`, `encrypted_material` (same envelope as installation tokens), `environment`, `status`
   (`active` | `invalid` | `ended`), `created_at`, `updated_at`, `expires_at`. One active push-to-start token per
   installation; one active activity token per time entry and installation. Rows go when the installation is detached,
   the session ends or the person turns the Live Activity off.
2. `native_live_activity_events`: the outbox. `id`, `workspace_id`, `employee_id`, `time_entry_id`, `event`
   (`start` | `update` | `end`), `content_state jsonb` (validated shape, no pay), `stale_at`, `dismiss_at`,
   `created_at`, `lease_until`, `attempts`, `sent_at`, `outcome`. Kept 30 days.
3. `native_glance_refreshes`: `employee_id`, `reason` (`schedule`, `requests`, `today`), `requested_at`,
   `dispatched_at`. Coalesced to one per person per 15 minutes, kept 7 days.

### Routes (new, under `/api/mobile/v1`)

| Route | What | Auth |
|---|---|---|
| `PUT /employee/live-activity/start-token` | Saves or rotates the push-to-start token | Session plus the installation's signed challenge (operation `live_activity_start_token`, same protocol as `native-enrollment-protocol.md`) |
| `POST /employee/live-activity/activity-token` | Saves the update token for one time entry | Same, operation `live_activity_update_token` |
| `DELETE /employee/live-activity` | Turns the Live Activity off for this installation | Session |
| `GET /owner/notifications/[id]/preview` | Short preview for the banner: kind, request ID, revision, short name, dates. 404 once decided or not this Owner's | Session (read by the notification service) |

The approval itself uses the existing Owner decision route unchanged.

### Events and dispatch

- **Punch event:** after the Clocker's punch transaction records a clock-in, break start, break end or clock-out, the
  same transaction inserts a `native_live_activity_events` row when `NATIVE_LIVE_ACTIVITY_ENABLED` is on. With the flag
  off, the punch route does exactly what it does today. A failure to enqueue never fails the punch: if the flag is on
  but the table is missing, the insert is skipped and logged.
- **Dispatch:** a new worker mode `native-live-activity` beside `native-dispatch`. APNs with
  `apns-push-type: liveactivity`, topic `<app id>.push-type.liveactivity`, priority 10 for start and end, 5 for break
  updates, `event` start, update or end, `attributes-type: OnShiftAttributes`, an alert only on start ("On shift at
  Calle Loíza" · "En turno en Calle Loíza"). Same transport limits, credential handling and handoff rechecks as
  `native-provider-contract.md` (current session, installation generation, still clocked in).
- **Glance refresh:** schedule publish or change for a person, a new or decided request (for the Owner), and Owner
  Today changes enqueue `native_glance_refreshes`; the worker sends `apns-push-type: background`, priority 5,
  `{"aps":{"content-available":1},"nevora":{"version":1,"refresh":["glance"]}}`. No content. iOS 26's widget push
  updates (`apns-push-type: widgets`) are the Phase 4 path for live Owner widgets and are not built here.
- **Flags:** `NATIVE_LIVE_ACTIVITY_ENABLED`, `NATIVE_GLANCE_REFRESH_ENABLED`, `NATIVE_REQUEST_PREVIEW_ENABLED`, all off
  by default, each also requiring the existing native push delivery gates.

## Privacy rules

1. No pay amounts, rates, balances in money, or anything payroll on a widget, Live Activity, notification, Siri answer
   or Spotlight item. Enforced by the snapshot model (no field), a Kit test on its encoded keys, the content-state
   validator on the server, and a strings check on new copy.
2. Lock Screen surfaces show time, day and location at most for the person's own shift, and counts only for the Owner.
   Names appear only on the Home Screen medium widget, in Siri answers after unlock, and in a banner preview.
3. Request reasons, notes, phone numbers, emails and addresses are never in the snapshot, a preview or a push.
4. APNs payloads stay content-free; text that names a person is fetched by the device over the session.
5. Sign-out and every session end clear the snapshot, end any Live Activity, delete its tokens and reload widgets.
6. No location permission in this phase.

## Accessibility and Reduce Motion

- Widgets and the Live Activity: full-sentence VoiceOver labels, Dynamic Type up to the largest widget sizes with
  layouts that drop secondary lines rather than truncate, 4.5:1 contrast in light, tinted and clear modes.
- Timers: `Text(timerInterval:)` is read by VoiceOver as a duration; the label adds the start time.
- Reduce Motion: no custom animations in widgets; content transitions use `.opacity` when Reduce Motion is on; the
  Face ID cover fades instead of scaling; the Liquid Glass pass inherits the system's reduced motion and transparency.
- Notification actions and Siri flows: every outcome is announced as text, not only as a haptic.
- 44 pt targets in the app; widget tap areas are the whole widget or full rows.

## Spanish

Every new string is written in Puerto Rico Spanish at the same time as English (tú, "dueño", "ponche", "En turno",
"días libres", no English words, no exclamation marks, no em dashes). The App Shortcuts phrases have two or three
variants per intent in each language; Jose or the pilot employees confirm them before release. The strings check
covers the app and the widget extension catalogs.

## Test plan

- **Kit (`swift test`):** snapshot building (current and next shifts, approved can't-work left out, cap of three
  upcoming and six on now, unreadable request kinds as nil), timeline moments across midnight and time zones,
  freshness thresholds per body, name shortening (two surnames, particles, single names, accents), On shift state
  (timer start with completed breaks, break timer, ended totals), store round trip, version mismatch, clear, and the
  no-pay key tripwire.
- **Build:** `xcodebuild build-for-testing` for the app and the widget extension; strings check clean.
- **UI tests (Simulator, when the parent assigns one):** the intents through `-nevora-intent` launch routes; widget
  timelines through WidgetKit previews rendered to images; Live Activity start and break through the stub's
  push-to-start simulation (`xcrun simctl push` with a fictional payload); notification actions with a stubbed preview;
  Face ID with the Simulator's enrolled and matching faces; accessibility audits on every new screen; Spanish at the
  largest text size; Reduce Motion on.
- **Server (Codex):** unit and owned-Postgres tests for the token routes, the punch outbox (flag off: no row, no
  behaviour change; flag on: one row per punch, in the same transaction), dispatch with fake APNs, and the preview
  route's ownership checks.
- **Audit:** Impeccable audit and Rams review on every new surface; evidence under the phase's evidence folder.
- **Device-only gaps, listed until Jose's iPhone is connected:** real push-to-start, Dynamic Island, Face ID on hardware,
  tinted and clear Home Screen modes, VoiceOver.

## Status, December 7

Built on `claude/ios-phase3`, no Simulator used:

- Kit `Glance/`: `GlanceSnapshot` (builders, freshness), `GlanceTimeline`, `OnShiftState`, `GlanceStore` (file and memory),
  `GlanceName`, `WaitingRequest` and `OutsideApproval`, `GlanceLink` (deep links and the pending-link store). Kit tests:
  211 pass (27 new across `GlanceTests`, `WaitingRequestTests`, `GlanceLinkTests`).
- App Intents in `App/Intents/`: `NextShiftIntent`, `WhoIsOnIntent`, `ApproveRequestIntent` (with `OwnerRequestEntity`
  and its query), `OpenRequestsIntent`, `AskForTimeOffIntent`, and `NevoraShortcuts` with English phrases and Spanish
  in `App/AppShortcuts.xcstrings`.
- Widget extension `NevoraWidgets` (`Widgets/`): Next shift, On now, Needs you and the On shift Live Activity layouts,
  with previews. `Shared/` holds `OnShiftAttributes` and the Inter font (moved from `App/Resources/Fonts`).
- `generate-project.py` adds the widget target and its embed phase; `tools/strings.py` checks both catalogs.
- `xcodebuild build-for-testing` succeeds for the app and the extension; strings check: 1611 keys, 0 problems.

Later the same day, after builds were cleared (commits `9045290fc`, `ffbb28b8f`, `0241d5946`, `2906a5388`):

- The app writes the glance snapshot from Home, Hours and the Owner's stores and clears it at every session end;
  `RootView` follows widget, Live Activity and Siri links and a banner's Review.
- Live Activity "On shift": started and ended from Hours now, with a break timer and a stale date 8 h after clock-in;
  push-to-start and update tokens reported under the signed push challenge to the three routes in "Server work" (a 404
  reads as "not offered"); a More switch to turn it off; a swipe-away is remembered for that punch.
- Banner approval: `OWNER_REQUEST` with Approve (`.authenticationRequired`) and Review; the notification service
  rewrites "Open NEVORA." from the preview route within 8 s; approval reads the request fresh, runs the outside-approval
  and schedule checks, sends one decision under one operation ID, and says the outcome in a local notification.
- Face ID: a switch in More, a cover window above the app (it covers sheets and alerts and keeps VoiceOver inside),
  2 minutes away, the password as fallback, and a changed enrollment turning the switch off.
- Kit tests: 226 pass. Strings check: 1632 keys, 0 problems.
- Simulator UI runs (`UITests/Phase3UITests.swift`, iPhone 18 Pro, local fictional stand-in): all four pass. Apple's
  audit on every state with 0 counted issues; leak scan 0 on every run. The runs found and fixed three bugs: a crash
  after Approve on a banner, the cover not covering sheets or VoiceOver, and an orphaned period at the largest size.

Second Simulator hour, later on December 7 (iPhone 17 Simulator, local fictional stand-in):

- The four UI tests pass again with the entitlements in; widget rendering on the Home Screen passes; the chrome tour
  passes before and after; the Reduce Motion run is recorded in the handover. Leak scan 0 on every run.
- Widgets, redesigned three times after Jose's review: a quiet label with a status pill, one figure, a track (On now
  draws one segment per scheduled person, amber for not clocked in), a hairline, then a row with who is on or the next
  shift. `GlanceWriter` reloads every timeline when the signed-in role changes.
- Liquid Glass: iOS 27 ignores `UIDesignRequiresCompatibility`, so the before and after screenshots are identical. A
  classic comparison needs an iOS 26 Simulator runtime; on iOS 27 the system look is the only look.
- TestFlight prep: both extensions carry a privacy manifest; version keys match (1.0.0, build 1). The first archive
  needs `aps-environment` = `production` and a Release `NEVORA_BACKEND_ORIGIN`.

Still open: the real Face ID prompt (the tests use a Debug stand-in), push-to-start on a device (needs Jose's push
setup), and tinted and clear Home Screen modes on a device.

## Order of work

1. Today: this plan; the Kit snapshot model and tests; the App Intents definitions; the widget extension target
   compiling. No Simulator needed.
2. Snapshot writing from the stores, sign-out clearing, widget UI polish with previews (first Simulator slot).
3. Live Activity UI and token reporting against a local stub; server spec handed to Codex.
4. Notification service extension and banner approval (after Jose's keychain decision).
5. Face ID lock (after the Remember me branch merges).
6. Liquid Glass pass screenshots for Jose.
7. Evidence run, audit, Rams, handoff.

## Decisions made by recommendation

1. Widgets read only the App Group snapshot and never call the network or hold a token.
2. Freshness: Employee shifts usable for 24 h; the Owner's On now ages after 15 minutes and hides names after 2 h.
3. No Decline action on banners; no punch buttons in widgets or the Live Activity.
4. Siri approves only requests the server marks approvable with no warning, after confirmation and unlock.
5. `AskForTimeOffIntent` opens the sheet instead of sending.
6. Face ID uses biometrics only, with the NEVORA password as the fallback; it locks after 2 minutes in the background.
7. Live Activity alert text only on start; break updates are silent.
8. Short names ("Ana R.") on the Owner's surfaces, first surname initial for two-surname names.
9. Minimum iOS 18 (Jose's decision); only iOS 26 checks remain.
10. No Liquid Glass switch in code: the system chrome already has it; an opt-out is one Info.plist key if Jose says no.
11. Shared `Shared/` folder for the font and Live Activity type, instead of duplicating them.
12. Server work is specified for Codex, behind flags that are off by default.
13. App Shortcut tiles use SF Symbol names, because iOS draws them and takes only system symbols. Everywhere we draw,
    Phosphor stays.
14. Entitlements are wired on the branch; the Apple account changes happen when Jose signs in and builds.
15. Widget copy reuses the app's Spanish where the key already exists ("Needs you" · "Te necesita").

## Needs Jose

1. **Apple account (Jose's hands, after he signs into Xcode):** enable Push Notifications and App Groups on the App ID; register the App Group
   (`group.com.velani.nevora.employee.development`, and the production one later); register the widget and
   notification service App IDs with the App Group; the APNs auth key in the server's secret store when Codex asks.
2. **Security:** let the app copy the Owner's session into a shared Keychain access group (keychain sharing on the App
   ID, then `NEVORASharedKeychainGroup` in Info.plist) so the notification service can fetch the banner preview. The
   code is in and dormant until then; Employees never share theirs, and sign-out removes the copy. Without it, the
   banner stays generic and Owners approve from inside the app.
3. **Liquid Glass:** system chrome only (decided). On iOS 27 the opt-out key no longer applies, so the system look
   ships; an iOS 26 comparison needs that Simulator runtime installed.
4. **Minimum iOS 18:** decided December 7; done.
5. **Spanish phrases for Siri:** Jose approved all 8 in `App/AppShortcuts.xcstrings` as written (December 7); final for
   the first release, kept exactly as they are.
