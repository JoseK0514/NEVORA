# Native iOS capabilities that make a workforce/scheduling app feel premium (iOS 26, WWDC25)

Research date: 2026-12-05. Scope: iOS 26 / WWDC25 baseline, with changes since iOS 17/18 flagged.

Version flag for the report writer: WWDC26 has already happened, and Apple's session pages reference iOS 27 (for example a WWDC26 Live Activities session, https://developer.apple.com/videos/play/wwdc2026/223/, and a WWDC26 localization session, https://developer-rno.apple.com/videos/play/wwdc2026/213). Connecteam's App Store release notes also mention an "iOS 27 Beta keyboard fix" (https://apps.apple.com/us/app/connecteam-team-management/id1121613912). These notes stay on iOS 26 as asked, but iOS 27 additions were not researched and may supersede some details.

Sourcing convention: claims with a link were seen in this session. Points labelled "prior knowledge, not re-verified" are from Apple documentation known before this session and should be checked before they go into a spec.

---

## 1. Home Screen and Lock Screen widgets, interactive widgets, Control Center controls

### Takeaway
In iOS 26 a widget must look right in accented (tinted/clear Liquid Glass) rendering as well as full colour, and it can now be refreshed by APNs push, which suits "next shift", "who's on now" and "pending approvals" widgets fed by server changes. Controls (Control Center, Lock Screen, Action button) now also appear on Mac and Apple Watch, so a "Clock in" control reaches more places.

### Cited Findings
- iOS 26 Home Screen/Notification Center looks use accented rendering: "the widgets content is generated using accented rendering mode, tinting all of the content to white. Then the widgets background is removed and replaced with a themed glass or tinted color effect." — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- APIs: `@Environment(\.widgetRenderingMode)` (`.fullColor` / `.accented`) and `Image.widgetAccentedRenderingMode(_:)` with `.accented`, `.desaturated`, `.accentedDesaturated`, `.fullColor`. Apple advises `.desaturated` or `.accentedDesaturated` for most images and `.fullColor` only for media artwork. — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- New in iOS 26: "Widgets across all WidgetKit platforms can now be updated by push updates through APNS." Setup: a `WidgetPushHandler` type implementing `pushTokenDidChange(_:widgets:)`, `.pushHandler(...)` on the widget configuration, the Push Notifications entitlement on the widget extension, and an APNs POST with push type `widgets`, topic `<bundle ID>.push-type.widgets`, body `{"aps":{"content-changed":true}}`. Push updates are budgeted; `WidgetCenter.reloadTimelines` from the running app is not. — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- Apple's decision rule from the same session: urgent or important updates should be a user notification; "limited-time, regularly updating events" should be a Live Activity; widgets show glanceable state. — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- Widgets come to all CarPlay cars in iOS 26 (systemSmall, StandBy style, touch supported). — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- Controls in iOS 26 cycle: on macOS Tahoe they can sit in Control Center or the menu bar, including controls from iOS apps on Apple silicon Macs; on watchOS 26 they appear in Control Center, the Ultra Action button and the Smart Stack, and can come from the iPhone app with no watch app. — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- watchOS 26 adds relevance widgets (`RelevanceKit`, `RelevanceConfiguration`, `RelevanceEntriesProvider`) that appear in the Smart Stack only while relevant, for example near a date interval. — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- iOS existing widgets appear automatically on visionOS 26; `levelOfDetail` and `systemExtraLargePortrait` are visionOS-specific. — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- Competitors: Deputy shipped an iOS Today widget for managers showing who is on shift, on break, late or scheduled (post is roughly 4.7 years old). — [Deputy What's New](https://whatsnew.deputy.com/ios-goodies-live-cards-on-home-and-today-widget-6ATRe). Connecteam's release notes mention "homepage widgets" and "widget flows for admins" (9.1.8 to 9.1.11), but these read as in-app dashboard widgets, not WidgetKit. — [Connecteam App Store](https://apps.apple.com/us/app/connecteam-team-management/id1121613912). Homebase's and When I Work's App Store pages do not mention widgets. — [Homebase App Store](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379), [When I Work App Store](https://apps.apple.com/us/app/when-i-work-employee-scheduling/id383126470)

### Inferences
- Employee widgets: "Next shift" (small: time and location; medium: next 2 to 3 shifts), Lock Screen accessory rectangular "Shift at 9:00, Main St", and an interactive widget button "Clock in" or "Start break" that runs an App Intent. Owner widgets: "On now / late / no-show" counts, "Approvals waiting" (time off, swaps), today's labour cost versus plan.
- Push widget updates fit Owner widgets well: a late clock-in or a swap request changes server state, and the server can push a `content-changed` without the app running.
- Interactive widgets (iOS 17) and Controls (iOS 18) are prior knowledge, not re-verified this session: interactive widgets use `Button(intent:)`/`Toggle(isOn:intent:)` with App Intents; controls use `ControlWidget` with `ControlWidgetButton`/`ControlWidgetToggle`.
- Clock-in from a widget or control must still pass the same server checks as the app (geofence, schedule window, role). Treat the widget as a trigger; never trust widget-side state.
- Privacy: widgets render on the Lock Screen and in StandBy, so pay rates, colleague names and labour cost should not show on Lock Screen families, or should honour the redacted/privacy-sensitive state (`privacySensitive()`, prior knowledge).
- Effort/risk: Medium. Needs a widget extension, an App Group for shared session/cache, and an App Intent layer; push widgets need server APNs work (backend is Codex's lane). Low product risk; the main risk is stale or wrong data on a glance surface.

### Gaps
- No confirmation found that Homebase, When I Work, 7shifts, Sling, Square Team or Workjam ship WidgetKit widgets or Controls today; their App Store pages either omit it or could not be fetched (7shifts App Store URL returned 404).
- Did not read Apple's "Optimizing your widget for accented rendering mode and Liquid Glass" article in full.

---

## 2. Live Activities and Dynamic Island (shift in progress, break timer), push-to-start, AlarmKit

### Takeaway
A "shift in progress" Live Activity with a break timer is the clearest premium differentiator: none of the competitor App Store pages checked mention one. iOS 26 extends Live Activities to CarPlay, Apple Watch and the macOS Tahoe menu bar at little or no extra cost, and AlarmKit adds break-ending countdowns that cut through silent mode.

### Cited Findings
- iOS 26: Live Activities on CarPlay via `.supplementalActivityFamilies([.small])` and `@Environment(\.activityFamily)`; adopting this "also improves the Live Activity on a paired Apple Watch ... without the need for a separate watchOS app." — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- "Live Activities from a paired iPhone will now appear in macOS Tahoe" in the menu bar, requiring iPhones on iOS 18 or later, with "no code changes required." — [WWDC25 What's new in widgets](https://developer.apple.com/videos/play/wwdc2025/278/)
- Broadcast push (iOS 18, WWDC24) lets one channel update many Live Activities; the app requests the activity with a channel push type and channel ID. Broadcast pushes update or end activities but cannot start them. — [WWDC24 Broadcast updates to your Live Activities](https://developer.apple.com/videos/play/wwdc2024/10069/); [swift-ios-skills ActivityKit notes](https://github.com/dpearson2699/swift-ios-skills/blob/main/skills/activitykit/SKILL.md) (secondary)
- Push-to-start tokens require iOS 17.2 or later. — [swiftcrafted.dev iOS 26 guide](https://swiftcrafted.dev/article/live-activities-dynamic-island-ios-26-swiftui-activitykit-guide) (secondary)
- One unconfirmed report describes a push-started activity that never received broadcast updates on its channel, possibly related to an iOS 26 change. — [GitHub issue](https://github.com/jonatansoderberg/Maui.Spine/issues/288)
- AlarmKit (new in iOS 26): an alarm "breaks through the silent mode and the current focus"; countdown alarms must be paired with a custom Live Activity shown on the Lock Screen, Dynamic Island and StandBy; the user must grant permission. — [WWDC25 Wake up to the AlarmKit API](https://developer.apple.com/videos/play/wwdc2025/230/); [AlarmKit docs](https://developer.apple.com/documentation/alarmkit/scheduling-an-alarm-with-alarmkit.md)
- Reliability caveat: one developer reports countdown alarms on locked iOS 26.5 devices firing late (up to several minutes) or silently. — [Apple Developer Forums](https://developer.apple.com/forums/thread/825427)
- Competitors: Homebase, When I Work and Connecteam App Store pages do not mention Live Activities. — [Homebase](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379), [When I Work](https://apps.apple.com/us/app/when-i-work-employee-scheduling/id383126470), [Connecteam](https://apps.apple.com/us/app/connecteam-team-management/id1121613912). Deputy's Apple Watch app has a shift-status complication and clock-on/off reminders on the watch, but SSO users cannot use it. — [Deputy Help](https://help.deputy.com/hc/en-au/articles/4753080683279) (via search summary)

### Inferences
- Employee Live Activity "On shift": compact leading = elapsed time or role glyph, trailing = time until shift end; expanded = location, "Start break"/"End shift" buttons (App Intents, iOS 17+ interactive Live Activities, prior knowledge); Lock Screen = progress bar from start to scheduled end with break status. On break, swap to a countdown (`Text(timerInterval:)`, prior knowledge) and optionally an AlarmKit countdown so the "break ends" alert cuts through silent mode.
- Push-to-start for "Your shift starts in 15 minutes" (pre-shift activity) needs server work; a local start at clock-in needs none. Start local first.
- Owner Live Activity: "Today's floor" (on now / late / on break) via a single broadcast channel per location is plausible but mostly useful for small teams; validate demand before building.
- Limits, prior knowledge, not re-verified this session (the documentation page did not render): an activity runs up to about 8 hours, then remains on the Lock Screen up to about 4 more hours; payload limit about 4 KB; users can turn Live Activities off per app; check `ActivityAuthorizationInfo().areActivitiesEnabled`. An 8-hour cap matters: a 10 to 12 hour shift needs the activity to end and restart or degrade gracefully.
- Privacy: Lock Screen visibility means no pay rate or colleague names. Live Activities need no permission prompt, but AlarmKit does.
- Effort/risk: Medium for local-only; Medium-High with push-to-start/broadcast (APNs tokens, server state machine). AlarmKit adds permission friction and a reported reliability issue; treat it as an opt-in enhancement.

### Gaps
- Could not verify exact ActivityKit duration and size limits from Apple's page in this session.
- No source found for iOS 26-specific ActivityKit API additions beyond CarPlay/Watch/Mac presentation (for example scheduled start dates).
- No evidence found for 7shifts, Sling, Square Team or Workjam Live Activities either way.

---

## 3. App Intents, Siri, Shortcuts, Spotlight, Apple Intelligence

### Takeaway
App Intents is the single investment that powers widgets buttons, controls, Live Activity buttons, Shortcuts, Spotlight and Siri. iOS 26 adds interactive snippets and a Shortcuts "Use Model" action that can reason over an app's entities, which makes exposing `Shift` and `TimeOffRequest` entities worthwhile.

### Cited Findings
- Interactive snippets (iOS 26) are tailored views built from App Intents, used to ask for confirmation or show a result; buttons in a snippet run existing intents. — [WWDC25 session 275](https://developer.apple.com/videos/play/wwdc2025/275/)
- Snippets come in two types, results and confirmations, and bring buttons and stateful information to Siri, Spotlight and Shortcuts. — [WWDC25 session 281](https://developer.apple.com/videos/play/wwdc2025/281/)
- App Intents expose core app functionality in Shortcuts and Spotlight; on Mac, users can now run Shortcuts actions, including an app's actions, directly from Spotlight. — [WWDC25 session 260](https://developer.apple.com/videos/play/wwdc2025/260/)
- New Shortcuts "Use Model" action lets people use Apple Intelligence models in shortcuts and works with the app's entities. — [WWDC25 session 260](https://developer.apple.com/videos/play/wwdc2025/260/)
- Competitors: none of the fetched App Store pages (Homebase, When I Work, Connecteam) mention Siri or Shortcuts; Connecteam's "Shortcuts" note refers to in-app Help Desk shortcuts. — [Homebase](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379), [When I Work](https://apps.apple.com/us/app/when-i-work-employee-scheduling/id383126470), [Connecteam](https://apps.apple.com/us/app/connecteam-team-management/id1121613912)

### Inferences
- Employee intents: `ClockInIntent`, `StartBreakIntent`, `EndBreakIntent`, `ClockOutIntent`, `ShowNextShiftIntent` (result snippet), `RequestTimeOffIntent` (confirmation snippet), `OfferShiftIntent`. Owner intents: `ShowWhoIsOnIntent`, `ApproveRequestIntent` (confirmation snippet), `PublishScheduleIntent` (confirmation, destructive-style).
- Expose `ShiftEntity`, `LocationEntity`, `TeammateEntity` (`AppEntity`, `IndexedEntity` for Spotlight, prior knowledge) so "Use Model" and Spotlight can reach them. Index only the signed-in user's own data, and de-index on sign-out.
- Use `AppShortcutsProvider` phrases in English and Spanish ("Fichar entrada" is Spain usage; Latin American users may say "marcar entrada"; validate wording with Spanish-speaking employees).
- Security: intents that change records (clock-in, approve, publish) should require the device to be unlocked (`authenticationPolicy` on the intent, prior knowledge) and go through the same server authorization as the UI.
- Effort/risk: Medium. Low platform risk; largest value because it is reused by widgets, controls and Live Activities.

### Gaps
- Did not verify whether third-party App Intents can participate in Siri's personal-context / on-screen awareness features as shipped in iOS 26 (Apple delayed parts of the Siri overhaul; no source fetched this session).
- Did not research the Foundation Models framework (on-device LLM) for in-app use such as summarising swap requests.

---

## 4. Rich and actionable push notifications, categories, Time Sensitive, communication notifications, summaries

### Takeaway
Notifications are where a native app beats the web most visibly: actionable categories (approve a swap from the banner), Time Sensitive for "shift starts in 15 minutes", and communication notifications for team chat. Use Time Sensitive sparingly; users can turn it off per app and iOS 26 AI summaries may compress anything that is not Time Sensitive.

### Cited Findings
- Communication and Time Sensitive notifications can both break through Focus and are announced by default. — [WWDC21 Send communication and Time Sensitive notifications](https://developer.apple.com/videos/play/wwdc2021/10091/)
- Time Sensitive requires the Time Sensitive Notifications capability and the `interruption-level` key (push) or `interruptionLevel` on content (local); it breaks through Notification Summary and Focus, but users can turn it off per app. — [OneSignal docs](https://documentation.onesignal.com/docs/en/ios-focus-modes-and-interruption-levels), [Courier guide](https://www.courier.com/blog/developer-guide-to-ios-26-priority-notifications) (secondary)
- Vendor guidance: promotional messages sent as Time Sensitive are perceived as spam and lead to permission revocation. — [Pushwoosh](https://www.pushwoosh.com/products/time-sensitive-critical-levels/) (secondary)
- In iOS 26, notification summaries were overhauled and renamed AI Summaries. — [Wikipedia: Notification Center](https://en.wikipedia.org/wiki/Notification_Center) (secondary; not confirmed by Apple source this session)
- Competitor signal: reviewers mention occasional notification and clock-in issues with When I Work. — [SoftwareFinder comparison](https://softwarefinder.com/resources/when-i-work-vs-homebase) (secondary)

### Inferences
- Category plan: `SHIFT_REMINDER` (Time Sensitive; actions "Clock in", "Running late"), `SWAP_REQUEST` (Owner; actions "Approve", "Decline", with `.authenticationRequired`), `TIME_OFF_REQUEST` (same), `SCHEDULE_PUBLISHED` (passive; action "View week"), `TEAM_MESSAGE` (communication notification with `INSendMessageIntent` donation so it shows the sender's avatar, prior knowledge).
- Use `relevanceScore` and `threadIdentifier` (prior knowledge) to group by location/week so summaries stay readable.
- "Running late" and missed clock-in alerts to Owners can be Time Sensitive; "schedule published" should be passive or active, never Time Sensitive.
- Do not put pay amounts in notification bodies; previews show on the Lock Screen by default when unlocked.
- Effort/risk: Low-Medium for categories and actions; Medium for communication notifications (Intents donation, Notification Service Extension). Main risk is notification fatigue leading users to disable the app's notifications or its Time Sensitive permission.

### Gaps
- No Apple primary source found describing how iOS 26 AI Summaries / prioritisation treat third-party notifications, or whether apps can opt out.
- No competitor evidence found about actionable notification categories.

---

## 5. Liquid Glass design language (iOS 26)

### Takeaway
Recompiling with Xcode 26 gives standard SwiftUI tab bars, toolbars, sheets and controls the Liquid Glass look automatically; most work is removing custom backgrounds and tints that fight it. Homebase already shipped a "Liquid Glass Redesign", so this is table stakes rather than a differentiator.

### Cited Findings
- Building with the Xcode 26 SDK updates the UI automatically; standard controls pick up the new design without code changes. — [WWDC25 Build a SwiftUI app with the new design](https://developer.apple.com/videos/play/wwdc2025/323/)
- Tab bar: `.tabBarMinimizeBehavior(.onScrollDown)`; `.tabViewBottomAccessory { }` with `\.tabViewBottomAccessoryPlacement` for an inline/expanded accessory; `Tab(role: .search)` with `.searchable` on the `TabView`. — [WWDC25 session 323](https://developer.apple.com/videos/play/wwdc2025/323/)
- Toolbars: automatic grouping, `ToolbarSpacer(.fixed/.flexible)`, `.sharedBackgroundVisibility(.hidden)`, `.badge`; use tint "only to convey meaning, such as a call to action"; remove custom backgrounds/darkening behind toolbar items; `.scrollEdgeEffectStyle(.hard, for: .top)` for dense UIs. — [WWDC25 session 323](https://developer.apple.com/videos/play/wwdc2025/323/)
- Sheets: partial-height sheets are inset with a Liquid Glass background by default; remove `.presentationBackground`; sheets can morph from the presenting button with `matchedTransitionSource` + `navigationTransition(.zoom(sourceID:in:))`. — [WWDC25 session 323](https://developer.apple.com/videos/play/wwdc2025/323/)
- Custom glass: `.glassEffect()`, `.glassEffect(in: .rect(cornerRadius:))`, `.regular.tint(...)`, `.regular.interactive()`, `GlassEffectContainer` (glass cannot sample other glass), `glassEffectID(_:in:)` for morphing; `.buttonStyle(.glass)` / `.glassProminent`; `.containerConcentric` corners; `backgroundExtensionEffect()`. — [WWDC25 session 323](https://developer.apple.com/videos/play/wwdc2025/323/)
- WWDC25 Group Lab summary (community-compiled): avoid overlapping glass, avoid tinting navigation bars for branding (move brand colour into content), prefer system controls over a custom tab bar; low contrast over dark content was a raised concern. — [Apple Developer Forums summary](https://developer.apple.com/forums/thread/791081)
- Homebase 5.18 (dated Sep 8 on the App Store page): "Liquid Glass Redesign: Our app now features the immersive Liquid Glass look..." — [Homebase App Store](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379)

### Inferences
- For NEVORA's brand: keep brand colour in content (cards, shift chips), not in the navigation chrome; use `.glassProminent` with tint only for the single primary action (Clock in). This aligns with Apple's "tint to convey meaning" guidance and with the project rule not to change brand/fonts/icons; it changes chrome treatment only.
- Good fits: `tabViewBottomAccessory` for an "On shift 3h 12m · Start break" mini-bar above the tab bar (mirrors the Music mini-player pattern); zoom-morph from a "+" toolbar button into the "New shift" sheet; `.scrollEdgeEffectStyle(.hard)` over a dense week grid.
- Accessibility: test with Reduce Transparency and Increase Contrast; Apple's session did not cover them (see Gaps).
- Effort/risk: Low to adopt baseline (recompile and remove custom backgrounds); Medium for custom glass components. Risk: legibility of dense schedule data under glass; never place glass over the schedule grid itself.

### Gaps
- Did not read Apple's "Adopting Liquid Glass" technology overview or the HIG Materials page for Reduce Transparency/Increase Contrast behaviour.
- Did not verify the `UIDesignRequiresCompatibility` opt-out key or its deprecation timeline (prior knowledge says it existed as a temporary opt-out in iOS 26; not re-verified).

---

## 6. Haptics, SF Symbols animation, sensory feedback, zoom transitions, scroll effects

### Takeaway
Small, well-placed motion and haptics (a success haptic and a Draw-On checkmark on clock-in, a zoom transition from a shift card into detail) are cheap and read as "native". SF Symbols 7 (iOS 26) adds Draw and Variable Draw animations suited to progress and confirmation.

### Cited Findings
- SF Symbols 7 introduces Draw ("allows symbols to imitate the organic flow of a handwritten stroke") and Variable Draw ("can be used to convey strength or progress"). — [WWDC25 What's new in SF Symbols 7](https://developer.apple.com/videos/play/wwdc2025/337/)
- Draw On animates symbols appearing; in SwiftUI it is applied via `symbolEffect` with value-based triggers. — [DEV Community write-up](https://dev.to/arshtechpro/wwdc-2025-sf-symbols-7-advanced-animation-and-rendering-techniques-f7m) (secondary)
- A developer reported the `.replace` drawOff portion rendering incompletely in a running app. — [Apple Developer Forums](https://developer.apple.com/forums/thread/824571)
- Zoom transition API (`matchedTransitionSource` + `navigationTransition(.zoom(sourceID:in:))`) is now also used for sheets morphing out of buttons in iOS 26. — [WWDC25 session 323](https://developer.apple.com/videos/play/wwdc2025/323/)
- `.scrollEdgeEffectStyle` is new in iOS 26 for tuning the soft/hard edge under toolbars. — [WWDC25 session 323](https://developer.apple.com/videos/play/wwdc2025/323/)

### Inferences
- Prior knowledge, not re-verified: `.sensoryFeedback(.success, trigger:)` (iOS 17) for clock-in/out, `.selection` for week paging, `.warning` for "outside geofence"; `symbolEffect(.bounce/.pulse)` (iOS 17); zoom navigation transitions (iOS 18); `scrollTransition`/`visualEffect` (iOS 17).
- Use Variable Draw for a shift-progress glyph (for example a clock symbol filling across the shift) and Draw On for the clock-in checkmark.
- Honour Reduce Motion (`accessibilityReduceMotion`) by swapping zoom/draw animations for cross-fades; haptics should never be the only confirmation.
- Effort/risk: Low. Risk is overuse: haptics on every tap feel cheap.

### Gaps
- No primary source fetched this session for `sensoryFeedback` API details.
- No competitor evidence on haptics/animation.

---

## 7. Calendar sync (EventKit vs ICS subscription) and Wallet passes

### Takeaway
For "add my shifts to my calendar", a server-hosted ICS subscription (webcal) needs no iOS permission and stays in sync with schedule changes; EventKit writes are one-time copies that go stale. iOS 17 made writing events lighter (write-only access, or no permission with the system editor). Wallet employee badges are not a practical option for a small-business app; they go through access-control partners.

### Cited Findings
- iOS 17+: an app can present `EKEventEditViewController` to create events without requesting calendar access; EventKitUI runs out of process. — [Apple: Accessing the event store](https://developer.apple.com/documentation/eventkit/accessing-the-event-store.md); [WWDC23 Discover Calendar and EventKit](https://developer.apple.com/videos/play/wwdc2023/10052)
- Direct writes need at least write-only access (`NSCalendarsWriteOnlyAccessUsageDescription`, `requestWriteOnlyAccessToEvents()`); write-only access cannot read events, including ones the app created. On iOS 17+, apps lacking the new keys are automatically denied. — [Apple: Accessing the event store](https://developer.apple.com/documentation/eventkit/accessing-the-event-store.md); [TN3152](https://developer.apple.com/documentation/technotes/tn3152-migrating-to-the-latest-calendar-access-levels.md)
- Wallet employee badges are available through a participating employer and an employer-provided app; the employee must use multifactor authentication on that account. — [Apple Support: Add an employee badge](https://support.apple.com/en-gb/HT213044); [Apple Platform Security](https://support.apple.com/en-ie/guide/security/sec30bdef041/web)
- Badge NFC access is delivered with partners (HID, Kisi, Verkada); a vendor forum thread asks why no public PassKit API exists for NFC employee badges. — [HID](https://core.hidglobal.com/solutions/employee-badge-apple-wallet), [Kisi](https://www.getkisi.com/guides/apple-wallet-access), [Apple Developer Forums](https://developer.apple.com/forums/thread/713868)
- Standard Wallet passes must be signed with an Apple-issued certificate tied to the developer account. — [Apple: Get started with Apple Wallet](https://developer.apple.com/wallet/get-started)

### Inferences
- Recommended: per-employee private ICS feed URL (revocable token, no pay data, shift title + location + role), opened via `webcal://` so iOS offers "Subscribe". Option B: "Add this shift" via `EKEventEditViewController` (no permission). Avoid full-access EventKit; reading the user's personal calendar for availability is a privacy-heavy ask.
- ICS caveat: iOS calendar subscriptions refresh on the system's schedule, so last-minute changes still need a push notification.
- Wallet: a generic, non-NFC "Team card" pass (name, role, location, QR/barcode for a kiosk) is feasible with a Pass Type ID certificate; NFC badges or NFC clock-in are not realistic without a partner programme. Value is low for most SMB teams.
- Effort/risk: ICS is Low on iOS (server work, Codex lane) and private-URL leakage is the main risk; EventKitUI is Low; Wallet generic pass is Medium (certificate, signing service, pass updates) with low payoff.

### Gaps
- Competitor calendar-sync methods (ICS vs in-app) were not verified this session.
- Current iOS refresh frequency for subscribed calendars was not verified.

---

## 8. Face ID, passkeys, AutoFill, Sign in with Apple, Keychain

### Takeaway
Face ID re-unlock and passkeys are now expected: Homebase added Face ID/Touch ID sign-in and moved to phone-number and passwordless sign-in in 2026. Sign in with Apple is only required when the app offers third-party social login, and Guideline 4.8 now accepts any equivalent privacy-preserving login.

### Cited Findings
- Guideline 4.8: apps using a third-party or social login must also offer an equivalent login option that limits data collection to name and email (among other features); Sign in with Apple meets the requirements, but the current text does not mandate it specifically. — [App Review Guidelines PDF](https://developer.apple.com/support/downloads/terms/app-review-guidelines/App-Review-Guidelines-English-UK.pdf); [Apple Developer Forums 4.8 thread](https://developer.apple.com/forums/thread/765145)
- Developers reported rejections in 2024 unless Sign in with Apple was present; no Apple confirmation found. — [Apple Developer Forums](https://developer.apple.com/forums/thread/760113)
- iOS 26 adds a passkey Account Creation API (`ASAuthorizationAccountCreationProvider`) for one-tap passkey-first sign-up with prefilled, editable details. — [WWDC25 session 279](https://developer.apple.com/videos/play/wwdc2025/279/); [Corbado](https://www.corbado.com/blog/wwdc25-passkeys-os26) (secondary)
- Automatic passkey upgrades (WWDC24, iOS 18): with a `.conditional` registration request the system can create a passkey after a password sign-in. A developer asked whether it works on iOS 26 with no answer found. — [WWDC24 session 10125](https://developer.apple.com/videos/play/wwdc2024/10125/); [Apple Developer Forums](https://developer.apple.com/forums/thread/797848)
- Homebase 5.12 (Jul 28): "Turn on Face ID or Touch ID to sign in with just a look or a tap." 5.24 (Oct 22): phone sign-in became primary and email sign-in became passwordless with a password fallback. — [Homebase App Store](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379)
- Deputy's Apple Watch app is not available to SSO users. — [Deputy Help](https://help.deputy.com/hc/en-au/articles/4753080683279)

### Inferences
- If NEVORA's iPhone app offers only its own email/phone/passkey sign-in (no Google/Facebook), 4.8 does not require Sign in with Apple. Adding Google later triggers it.
- Stack: passkeys with Associated Domains (`webcredentials:`), password AutoFill fallback, SMS one-time-code AutoFill (`.textContentType(.oneTimeCode)`, prior knowledge), Face ID gate (`LAContext`, `NSFaceIDUsageDescription`, prior knowledge) to reopen the app and to confirm sensitive Owner actions (publish schedule, approve payroll-affecting edits).
- Keychain: store refresh tokens with `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` in a shared Keychain access group so widgets/intents can authenticate (prior knowledge). Shared kiosk/tablet mode needs a different model (per-employee PIN, no persistent personal tokens).
- Face ID must not be used as proof of identity for time records; it unlocks the device user's session, it does not prove which employee is clocking in.
- Effort/risk: Face ID gate Low; passkeys Medium (server WebAuthn, Codex lane); Sign in with Apple Medium and only if social login exists.

### Gaps
- Exact current 4.8 wording was not re-read from the live guidelines page this session (PDF link from search).
- No data found on passkey support at When I Work, 7shifts, Connecteam, Sling, Square Team or Workjam.

---

## 9. Location: geofenced clock-in, region monitoring, privacy strings

### Takeaway
Geofenced clock-in is standard among competitors (When I Work, Connecteam, Homebase), so the premium move is doing it with the least invasive permission: verify location at the moment of clock-in with When In Use, and make "remind me when I arrive" region monitoring an explicit opt-in. Auto clock-out on leaving a geofence (Connecteam) needs background location and draws App Privacy and battery scrutiny.

### Cited Findings
- `CLMonitor` (iOS 17) is limited to 20 simultaneous conditions, like CLRegion; extra conditions report `unmonitored`, and `conditionLimitExceeded` signals the overflow. — [Apple Developer Forums](https://developer.apple.com/forums/thread/769113); [twocentstudios Core Location tips](https://twocentstudios.com/2024/12/02/core-location-modern-api-tips/)
- iOS 18: an active `CLServiceSession` is needed for location updates to be delivered; `CLServiceSession(authorization: .whenInUse, fullAccuracyPurposeKey: ...)` example. — [twocentstudios](https://twocentstudios.com/2024/12/02/core-location-modern-api-tips/) (secondary)
- When I Work's App Store description: "Geofencing features to prevent buddy punching"; App Privacy lists Precise and Coarse Location linked to the user, for Analytics and App Functionality. — [When I Work App Store](https://apps.apple.com/us/app/when-i-work-employee-scheduling/id383126470)
- Connecteam 9.1.6: "Support for auto clock-out when leaving the geofence, even when clocked in with NFC"; its listing warns "This app may use your location even when it isn't open, which can decrease device battery life." — [Connecteam App Store](https://apps.apple.com/us/app/connecteam-team-management/id1121613912)
- Homebase restricts mobile clock-in to inside a geofence when one is set; a reviewer was blocked 316 m away. Its App Privacy lists Precise Location as data not linked to the user, for App Functionality. — [Homebase Help](https://support.joinhomebase.com/hc/en-us/articles/235228167-Mobile-time-clock-on-iOS-and-Android-apps); [Timeero review](https://timeero.com/reviews/homebase-review); [Homebase App Store](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379)
- 7shifts uses a separate app, 7punches, for time tracking. — [Connecteam comparison](https://connecteam.com/homebase-vs-7shifts/) (competitor-authored, secondary)

### Inferences
- Tier 1 (default): When In Use + `CLLocationUpdate` single fix at clock-in; send coordinates and accuracy to the server and let the server decide. Handle reduced accuracy (approximate location) with a clear "Turn on Precise Location for clock-in" explainer.
- Tier 2 (opt-in): "Remind me to clock in when I arrive" with `CLMonitor` circular conditions for the employee's next 1 to 3 shift locations only (stay well under 20), registered for a window around the shift, removed after. This needs Always authorization for background region wake (prior knowledge, not re-verified this session), so ask only after the user turns the feature on.
- Avoid automatic clock-in/out from region events; GPS drift and the 316 m example show the failure mode; use a notification ("You're at Main St. Clock in?") with an action.
- Info.plist: `NSLocationWhenInUseUsageDescription` (and `NSLocationAlwaysAndWhenInUseUsageDescription` only if Tier 2 ships), localised in Spanish. App Privacy label: Precise Location, App Functionality, linked to the user (truthful labelling; Homebase's "not linked" declaration is debatable for time records).
- Employment law: location tracking of employees has jurisdiction-specific notice/consent rules; this is a product/legal question, not only an iOS one.
- Effort/risk: Tier 1 Low-Medium; Tier 2 Medium-High (Always permission, App Review justification, battery, edge cases).

### Gaps
- Did not verify in Apple primary docs whether CLMonitor events wake a terminated app with only When In Use authorization on iOS 18/26.
- No primary source found on App Review treatment of Always location for workforce apps.

---

## 10. Localization (Spanish), Dynamic Type, VoiceOver for data-dense schedules

### Takeaway
Spanish is table stakes (Homebase, When I Work and Connecteam all list it). Xcode 26 String Catalogs add generated symbols and AI-generated translator comments. Apple's new App Store Accessibility Nutrition Labels make VoiceOver and Larger Text support publicly visible, which raises the bar for dense schedule grids.

### Cited Findings
- Languages: Homebase "English and Spanish"; When I Work "English, French, German, Italian, Spanish"; Connecteam lists English, Hebrew, Spanish and added Bulgarian, Croatian, Hungarian, Slovenian and Serbian (Latin) in 10.0.0. — [Homebase](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379), [When I Work](https://apps.apple.com/us/app/when-i-work-employee-scheduling/id383126470), [Connecteam](https://apps.apple.com/us/app/connecteam-team-management/id1121613912)
- Xcode 26: on-device model can auto-generate String Catalog comments describing the UI element, surrounding UI, placeholders and variables (Settings > Editing > "Automatically generate string catalog comments"); exports flag them "auto-generated". — [WWDC25 Explore localization with Xcode](https://developer.apple.com/videos/play/wwdc2025/225/); [Apple: Localizing text with a string catalog](https://developer.apple.com/documentation/xcode/localizing-and-varying-text-with-a-string-catalog.md)
- Xcode 26 can generate Swift symbols for String Catalog keys ("Generate String Catalog Symbols" build setting); Swift packages need `defaultLocalization` declared. — [Apple: Using generated localizable symbols](https://developer.apple.com/documentation/xcode/using-generated-localizable-symbols-in-your-code.md); [Apple Developer Forums](https://developer.apple.com/forums/thread/789813)
- Accessibility Nutrition Labels (announced WWDC25) show supported accessibility features on the App Store product page; support may be claimed only if users can complete all common tasks with that feature; Larger Text requires text to scale to at least 200% through a common task on iOS; App Review can ask developers to correct misleading labels. — [WWDC25 Evaluate your app for Accessibility Nutrition Labels](https://developer.apple.com/videos/play/wwdc2025/224/); [App Store Connect Help](https://developer-rno.apple.com/help/app-store-connect/manage-app-accessibility/overview-of-accessibility-nutrition-labels)

### Inferences
- Spanish: use String Catalog plural variations ("1 turno / 3 turnos"), `Date.FormatStyle` and `.formatted()` so times follow locale (24-hour in many Spanish locales), and budget about 20 to 30% extra width for Spanish labels in tab bars, buttons and chips. Localise App Shortcuts phrases, notification categories' action titles, widget display names, Live Activity strings and Info.plist permission strings (`InfoPlist.xcstrings`).
- Dynamic Type for dense schedules: switch the week grid to a vertical day list at accessibility sizes (`dynamicTypeSize.isAccessibilitySize`, prior knowledge); use `ViewThatFits`; never truncate shift times; let rows grow.
- VoiceOver: one accessibility element per shift (`accessibilityElement(children: .combine)` with a full label such as "Tuesday, 9 AM to 5 PM, Server, Main Street, open shift"), custom actions ("Offer shift", "Swap") via `accessibilityActions`, rotor entries for "Open shifts" / "Conflicts" (`accessibilityRotor`), and headings per day (prior knowledge APIs). Status must not be colour-only.
- Nutrition Labels: decide "common tasks" (view schedule, clock in/out, request time off, approve request, build schedule) and test each with VoiceOver, Larger Text, Dark Interface, Differentiate Without Color, Sufficient Contrast, Reduced Motion before claiming.
- Effort/risk: Localization Medium (copy volume; tone review for Latin American vs Spain Spanish). Accessibility Medium-High for the Owner schedule builder grid; misleading labels carry App Review risk.

### Gaps
- Did not verify which competitors declare Accessibility Nutrition Labels.
- Did not fetch the full Nutrition Label criteria list for each feature.

---

## 11. Competitor native-capability snapshot (cross-cutting)

### Takeaway
Among the competitors checked, native iOS depth is thin: Homebase leads on Liquid Glass and Face ID, Deputy on Apple Watch and an old Today widget, Connecteam on geofence automation and languages. No evidence was found of any competitor shipping Live Activities, App Intents/Shortcuts or push-updated widgets, which leaves room for differentiation.

### Cited Findings
- Homebase iOS: Liquid Glass redesign (5.18), Face ID/Touch ID sign-in (5.12), phone/passwordless sign-in (5.24), English and Spanish, requires iOS 17; no widgets, Live Activities, Apple Watch or Siri mentioned. — [Homebase App Store](https://apps.apple.com/us/app/homebase-employee-scheduling/id871544379)
- When I Work iOS: generic release notes only (14.3.1 to 14.7.13), requires iOS 17, five languages, geofencing; no widgets, Live Activities, Face ID, Siri or Liquid Glass mentioned. — [When I Work App Store](https://apps.apple.com/us/app/when-i-work-employee-scheduling/id383126470)
- Connecteam iOS: 10.0.2 current, requires iOS 15.5, geofence auto clock-out, background location, in-app homepage widgets; no Live Activities, Apple Watch, Face ID, Siri or Liquid Glass mentioned. — [Connecteam App Store](https://apps.apple.com/us/app/connecteam-team-management/id1121613912)
- Deputy: Apple Watch app with shift-status complication and clock reminders; historic iOS Today widget for managers. — [Deputy Help](https://help.deputy.com/hc/en-au/articles/4753080683279); [Deputy What's New](https://whatsnew.deputy.com/ios-goodies-live-cards-on-home-and-today-widget-6ATRe)
- 7shifts: time clock via a separate 7punches app. — [Connecteam comparison](https://connecteam.com/homebase-vs-7shifts/) (competitor-authored)

### Inferences
- Absence from App Store copy does not prove absence of a feature: When I Work's release notes are boilerplate. Treat "not mentioned" as "not marketed".
- Differentiation candidates, ordered by value/effort: (1) App Intents layer + interactive "Next shift / Clock in" widget and Control; (2) "On shift" Live Activity with break countdown; (3) actionable Owner approval notifications; (4) ICS subscription; (5) Liquid Glass-native chrome (parity, not differentiation).

### Gaps
- Sling, Square Team, Workjam and 7shifts App Store pages were not successfully fetched; no capability evidence found for them.
- Did not check Google Play or Android parity, and did not check Apple Watch apps beyond Deputy.
