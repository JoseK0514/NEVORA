# Employee iPhone app: where it can lead (December 8, 2026)

Status: proposals for Jose's pick. Nothing here is built yet. Branch `claude/emp-premium`, from `claude/ios-phase1` at
c62e7d197 (the Home shift dial).

Scope: the Employee role only. Owner screens are untouched. These are the larger moves. Spacing, alignment and hierarchy
tidy-ups belong to the clean-up session on `claude/emp-cleanup`.

## The short version

NEVORA already has more on the Lock Screen and Home Screen than any of the seven competitors: a Next shift widget, an
On shift Live Activity and Siri shortcuts. None of the seven lists a Live Activity, a Siri shortcut or a Control Center
control for employees (research below). The proposals build on that lead in two ways:

- **Make the whole shift day ambient:** the Live Activity covers before, during and after the shift, and you can answer
  notifications without opening the app.
- **Make the screens feel crafted:** a glass bar that keeps the key figure while you scroll, a calm picture of your
  week, the dial used everywhere for time, and one motion and haptics system.

**Recommendation:**

- Build 3, 4, 5 and 6 now. They need no backend.
- Start 1 in parallel: its app side now, and Codex's push-to-start when ready.
- Proposal 2 follows the APNs key.

## What I looked at

- **The app:**
  - the code at c62e7d197: `App/Design/*`, the Employee screens in `App/Screens/*`, and `Widgets/*`
  - the Home dial commit message
  - the Liquid Glass evidence from Phase 3, in the shared notes at `phase3/evidence/liquid-glass/`
  - the current Simulator walk, in [Simulator walk](#simulator-walk) below
- **Competitors:** the Employee apps of Homebase, 7shifts, When I Work, Deputy, Connecteam, Sling and Square Team. The
  sources are their App Store pages, release notes and help centres, read December 8–9, 2026. The table is below.
- **Apple platform:** the HIG pages on materials and Live Activities, WWDC24 sessions 10068, 10069 and 10144, WWDC25
  session 275, WWDC26 session 223, and the iOS 27 feature list.
- **Consumer benchmarks:** Flighty, DoorDash Dasher, Lyft, Starbucks, Apple Fitness and Duolingo (a warning, not a
  model). Mobbin screens are cited where used.

### Competitors, Employee app

US App Store ratings, read December 8–9, 2026.

| App | Clock-in | Lock Screen and Home Screen | Swaps and open shifts | Pay shown to the employee |
|---|---|---|---|---|
| Homebase (4.8) | Phone GPS and geofence; POS | None listed. Liquid Glass in v5.18 | Trades | Cash Out advance, $4.99 instant ([FAQ](https://www.joinhomebase.com/cash-out-faq)) |
| 7shifts (4.8) | A separate 7punches app | None listed | Shift Pool | On-demand pay and tips through Clair ([May 2026](https://finviz.com/news/351248/7shifts-launches-new-tip-payout-solution-through-on-demand-pay-product-with-clair)) |
| When I Work (4.8) | Geofence; the button counts down to the shift | Next Shift widget, Q1 2025 ([notes](https://help.wheniwork.com/articles/release-notes-january-to-march-2025)) | Swaps, drops | None |
| Deputy (4.8) | GPS; kiosk with face detection | Apple Watch app ([help](https://help.deputy.com/hc/en-au/articles/4753080683279)) | Swap, offer, pick up | Payslip alerts |
| Connecteam (4.9) | GPS, NFC, kiosk; auto clock-out ([Feb 2026](https://releases.connecteam.com/128446-february-2026-product-releases)) | In-app widgets only | Shift Swap | Total pay in the daily log |
| Sling (4.7) | GPS or IP rules | Nothing current | Offers; swaps on Pro only ([Toast](https://support.toasttab.com/en/article/Sling-by-Toast-Available-Shifts-Shift-Swaps-and-Shift-Offers)) | Managers only |
| Square Team (4.7) | Location-checked | None listed | Swap, claim | Hours, tips, estimated pay ([Square](https://squareup.com/us/en/staff/shifts/features)) |

App Store pages: [Homebase](https://apps.apple.com/us/app/homebase-team-management/id871544379),
[7shifts](https://apps.apple.com/app/id731444612),
[When I Work](https://apps.apple.com/us/app/when-i-work-employee-scheduling/id383126470),
[Deputy](https://apps.apple.com/us/app/477070330), [Connecteam](https://apps.apple.com/app/id1121613912),
[Sling](https://apps.apple.com/us/app/id922995624), [Square Team](https://apps.apple.com/us/app/square-team/id1435368303).

**Not verified:** that none of the seven has a Live Activity or a Control Center control. Neither appears in their
listings or release notes. In the competitors' apps, AI is for owners only. Homebase Assistant, for example, launched
for owners on October 20, 2026
([SiliconANGLE](https://siliconangle.com/2026/10/20/homebase-launches-ai-assistant-to-take-on-scheduling-and-payroll-for-small-business-owners)).

### Platform facts the proposals rely on

- **Liquid Glass:** for controls and navigation, never for content
  ([HIG, Materials](https://developer.apple.com/design/human-interface-guidelines/materials)). iOS 27 lets apps adjust
  it ([9to5Mac, June 12, 2026](https://9to5mac.com/2026/06/12/heres-everything-new-in-ios-27-and-more-per-apples-keynote-list/)).
- **Live Activity lifetime:** up to 8 hours active, then up to 4 more on the Lock Screen
  ([forum 797676](https://developer.apple.com/forums/thread/797676)).
- **Starting a Live Activity:**
  - Push-to-start needs iOS 17.2, and broadcast updates need iOS 18
    ([WWDC24 10069](https://developer.apple.com/wwdc24/10069)).
  - A scheduled start is new in iOS 26 and needs an availability check, since NEVORA supports iOS 18. A developer
    reports it can create a duplicate activity ([forum 851732](https://developer.apple.com/forums/thread/851732)).
- **Apple Watch:** phone Live Activities appear in the watchOS 11 Smart Stack without a Watch app, and
  `supplementalActivityFamilies(.small)` gives them a custom layout
  ([WWDC24 10068](https://developer.apple.com/wwdc24/10068)).
- **iOS 27:**
  - Live Activities show in the Dynamic Island in landscape and in StandBy
    ([WWDC26 223](https://developer.apple.com/videos/play/wwdc2026/223/)).
  - A new extra-large widget size
    ([9to5Mac, June 8, 2026](https://9to5mac.com/2026/06/08/ios-27-adds-extra-large-widgets-for-your-extra-large-needs/)).
- **iOS 18 SwiftUI** ([WWDC24 10144](https://developer.apple.com/videos/play/wwdc2024/10144/)):
  - the zoom navigation transition, which has reported bugs on iOS 26
    ([forum 807208](https://developer.apple.com/forums/thread/807208))
  - `onScrollGeometryChange`
  - `ControlWidget`
- **iOS 26:** interactive snippets for App Intents ([WWDC25 275](https://developer.apple.com/videos/play/wwdc2025/275)).

### Benchmarks

- **Flighty** is Apple's own example of best-in-class Live Activities
  ([Apple Developer news](https://developer.apple.com/news/?id=970ncww4)). One Activity changes through the trip, from
  before departure to after landing. Proposal 1 takes that shape.
- **DoorDash Dasher** keeps the current figure (this dash's earnings, or the week's when offline) at the top of the
  screen ([Dasher blog, Dec 2, 2025](https://dasher.doordash.com/en-us/blog/new-doordash-dasher-app)). It also has a
  weekly goal that resets on Mondays
  ([Sep 4, 2026](https://dasher.doordash.com/en-us/blog/earnings-goal-tracker)). Proposals 3 and 4 take the "one figure
  always in reach" idea. They show hours, never pay.
- **Apple Fitness** shows progress as a calm shape you read at a glance. Proposal 4 does the same for hours.
- **Duolingo's** streak works on fear of losing it, in its own words
  ([Duolingo blog](https://blog.duolingo.com/how-duolingo-streak-builds-habit)). That breaks NEVORA's trust rule, so
  there are no streaks here.
- **Mobbin references:**
  - [Google Health weekly bars](https://mobbin.com/screens/87da4565-88e3-4345-9001-744c9dafab89), where actual is
    measured against a goal line (proposal 4)
  - [Rover](https://mobbin.com/screens/e10665c4-1946-4a05-a188-e130838d3546) and
    [Craft](https://mobbin.com/screens/7acc039f-8ea2-42b6-a395-48b88079d708) day strips (proposal 3)

## Simulator walk

Walked on December 8, 2026 on an iPhone 18 Pro Max simulator, signed in as Employee 2 (Luis Ortiz, Costa Café,
fictional).

- **Stand-ins:** `profile_stub.py` for most screens, and `phase3_stub.py` (an open punch) for the clocked-in state.
- **The build:** Xcode builds on this Mac were stuck on its device service, so I installed a build that another session
  made at 20:43. Its `App/`, `Widgets/` and `Kit/Sources/` match c62e7d197 file for file.
- **Gaps:**
  - No Spanish or AX5 pass yet. Phase 2 does those.
  - Time's week list didn't load: neither stand-in serves the hours week.
  - The Live Activity was read from code, not seen on the Lock Screen.

Screens are in `employee-premium-direction-2026-12-08/screens/`.

| Screen | What's there now | What it means for this doc |
|---|---|---|
| Home (`now-home.png`) | The approved dial card, the band with two glass figures, Needs you, Quick actions | It's the strongest screen. Build around it |
| Home scrolled (`now-home-scrolled.png`) | The band shrinks to a plain teal slice. The bell, the profile button and the week figures scroll away | Proposal 3: keep the key figure and the two buttons in a glass bar |
| Home while clocked in (`now-home-clocked-in.png`) | With an open punch and no shift scheduled today, Home still says "Next shift · Tomorrow · starts in 12 h" | Home doesn't know you are working. Proposal 1's phases fix the Lock Screen side. The Home side is noted as a follow-up below |
| Schedule (`now-schedule.png`) | A glass week strip on the band, a changes banner, a day list with times as text | Proposal 6: the dial on day cards. Proposal 3: the strip stays pinned |
| Shift sheet (`now-shift-sheet.png`) | The time, Can't work and Swap shift; most of the sheet is empty | Proposals 5 and 6: zoom into it from the day, and show the dial and who works with you |
| Time, clocked in (`now-time-clocked-in.png`) | "Right now · 2 h · Since 6:53 PM", then the week's punches as a list | Proposal 4: a picture of the week and a receipt per shift |
| Requests (`now-requests.png`) | Three request types, Waiting with the adopted drawing | Proposal 2: answers to requests arrive on the Lock Screen |
| More (`now-more.png`) | "Show my shift on the Lock Screen: A timer from clock-in to clock-out" | Proposal 1 changes the sub-line to "From 2 h before your shift until it ends" · "Desde 2 h antes de tu turno hasta que termine" |
| Notifications (`now-notifications.png`) | The empty state with its drawing | No change |

**Follow-up outside this doc's scope:** Home's next shift card doesn't reflect an open punch when no shift is
scheduled today. Time knows ("Clocked in"), Home doesn't. That's for the defect session. The case is realistic (someone clocks
in to cover without a scheduled shift), so it's worth checking against the real server.

## The proposals, ranked

Ranked by how much more premium and modern the app feels for the effort. Scores use the trend-and-trust scorecard in
`docs/product/TEAM-RULES.md`: 0 to 2 per line, 12 of 16 to go ahead, and a 0 on Trust, Accessibility or Usability
blocks a proposal. The abbreviations are U Usability, F Familiarity, T Trust, A Accessibility, B Brand, D Durability,
C Cost and Co Continuity. Efforts are UI work on the iPhone: S is up to 2 days, M is 3–6 days and L is longer.

| # | Proposal | Screens | Effort | Backend (Codex) | U | F | T | A | B | D | C | Co | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Whole shift-day Live Activity | Lock Screen, Dynamic Island, Watch | M | Push-to-start, end push | 2 | 2 | 2 | 2 | 2 | 2 | 1 | 2 | **15** |
| 2 | Answer from the Lock Screen | Notifications | M | Push send path, APNs key | 2 | 2 | 2 | 2 | 1 | 2 | 1 | 2 | **14** |
| 3 | Glass bar that keeps the key figure | Every Employee screen | M | None | 1 | 2 | 2 | 2 | 2 | 1 | 1 | 2 | **13** |
| 4 | Week in hours and shift receipts | Time | M | None | 2 | 2 | 2 | 2 | 2 | 2 | 1 | 1 | **14** |
| 5 | Motion and haptics system | App-wide | S–M | None | 1 | 2 | 2 | 2 | 1 | 2 | 2 | 2 | **14** |
| 6 | The dial as NEVORA's time language | Schedule, widget, Island, receipts | S–M | None | 1 | 1 | 2 | 1 | 2 | 2 | 2 | 2 | **13** |
| 7 | Control Center control and Siri actions | Control Center, Action button, Siri | M | None (existing routes) | 2 | 1 | 2 | 2 | 1 | 2 | 1 | 2 | **13** |
| 8 | iOS 27 surfaces: StandBy and extra-large widget | StandBy, Home Screen | S | None | 1 | 1 | 2 | 2 | 1 | 1 | 2 | 2 | **12** |
| 9 | Shift pass in Apple Wallet | Wallet | L | Pass signing | 1 | 1 | 1 | 2 | 1 | 1 | 0 | 2 | 9, not recommended |

Prototypes are in `employee-premium-direction-2026-12-08/` beside this file (an HTML source and a PNG each):

- `p1-shift-day`: proposal 1
- `p4-lock-screen-actions`: proposal 2
- `p2-glass-header`: proposal 3, with proposal 6 on Schedule
- `p3-week-in-hours`: proposal 4

They use the app's own tokens, Inter, the Phosphor bold icons from the asset catalog, and the Home dial geometry, all
with fictional data.

### 1. One Live Activity for the whole shift day

- **What it is:** the On shift Live Activity has three phases.
  - **Before (2 h out):** where, when, who works with you, and a countdown on the dial.
  - **During:** today's timer, plus progress to the scheduled end and "1 h 48 min left".
  - **After:** the confirmed total and the week so far. It stays 15 minutes, then leaves on its own.

  In the Dynamic Island the compact glyph is the dial. The Apple Watch Smart Stack gets a small layout.
- **Screens:** the Lock Screen, Dynamic Island, StandBy and the Watch. `Widgets/OnShiftLiveActivity.swift`,
  `App/Native/LiveActivityCenter.swift` and `Shared/OnShiftAttributes.swift` change. Home doesn't.
- **Why it puts NEVORA ahead:**
  - None of the seven competitors lists a Live Activity, and only Deputy has a Watch app.
  - Flighty, Apple's best-in-class example, uses this exact shape: one Activity that changes with time.
  - It answers the two questions employees ask most, "when and where do I go" and "how long is left", without
    unlocking the phone.
- **Risks:**
  - Clarity: three phases share one layout, so each phase names itself first ("Next shift", "On shift", "Clocked out").
  - Truth: "Clocked out" and the total show only after the server confirms. There is no pay and no punch button, so
    punches stay on the Clocker, as today.
  - Reduce Motion: the timer uses system timer text, and the live dot doesn't pulse.
  - VoiceOver: one sentence per phase. The current code already does this for the on-shift phase.
- **Effort:** M.
- **Backend (Codex):**
  - A push-to-start about 2 hours before each shift (iOS 17.2+). On iOS 26+, the app can also schedule the start itself.
  - An end-of-shift push that carries the confirmed totals.
  - The 8 h + 4 h lifetime means a long shift moves from countdown to on shift as an update of the same Activity, not
    a new one.
- **New copy:**

  | English | Spanish |
  |---|---|
  | Next shift | Próximo turno |
  | to start | para empezar |
  | 1 h 48 min left | Quedan 1 h 48 min |
  | Clocked out at 3:04 PM | Ponchaste la salida a las 3:04 p. m. |
  | This week | Esta semana |
  | 24 of 32 h | 24 de 32 h |

### 2. Answer from the Lock Screen

- **What it is:** the notifications Jose picked on Dec 8 (open shifts, team Updates, shift confirmations) each carry an
  action that does the job.
  - "Ask for this shift" on an open shift.
  - "Got it" on an Update.
  - "Add to Calendar" when the dueño confirms.

  A long press shows the shift on the dial and who decides. A second notification confirms only after the server
  accepts the action.
- **Screens:** notifications, through `NotificationService/` and a notification content extension. The actions run
  as App Intents, so Siri and Shortcuts use the same code path.
- **Why it puts NEVORA ahead:** none of the seven competitors lists actionable notifications. Answering without opening
  the app is what makes a tool feel like part of the phone.
- **Risks:**
  - Trust: each action needs Face ID or the passcode while the phone is locked (`.authenticationRequired`). A failed
    action says so: "Your request didn't send. Open NEVORA to try again." · "Tu solicitud no se envió. Abre NEVORA
    para intentarlo de nuevo."
  - "Fits your availability" shows only if the server checked it.
  - Accessibility: system notification UI, so VoiceOver and Dynamic Type come with it.
- **Effort:** M.
- **Backend (Codex):** the push send path, the APNs key (still waiting on Jose), and an idempotent "ask for this shift"
  route for the background action.
- **New copy:**

  | English | Spanish |
  |---|---|
  | Ask for this shift | Pedir este turno |
  | Request sent | Solicitud enviada |
  | Ana T. will confirm here. | Ana T. te confirmará aquí. |
  | Got it | Entendido |
  | Shift confirmed | Turno confirmado |
  | Saturday is yours | El sábado es tuyo |

### 3. The band folds into a glass bar that keeps the key figure

- **What it is:** as you scroll, the teal band folds into a Liquid Glass bar that keeps the screen's one figure.
  - On Home: a small dial and "Starts in 2 h 15 min".
  - On Schedule: the week, its total and a day strip you can tap.
  - On Time: the week's hours.
  - On Requests: what's waiting.

  Home at rest doesn't change, and the approved dial card stays as it is.
- **Screens:** every Employee screen, through one change to `HeroScreen` in `App/Design/Hero.swift` plus a small
  per-screen figure.
- **Why it puts NEVORA ahead:**
  - It's what iOS does with large titles, applied to NEVORA's band and figures.
  - Dasher keeps the current earnings figure at the top for the same reason.
  - No competitor keeps a figure in its bar. Glass on chrome follows the HIG and Jose's Dec 7 rule.
- **Risks:**
  - Clarity: the bar holds one figure, never two.
  - Accessibility: Reduce Transparency and Increased Contrast make the bar solid teal `#0B6E69`. VoiceOver reads it as
    one element, and a tap scrolls to the top.
  - Reduce Motion: no interpolation; the bar switches in when the title is fully under it.
  - Durability: the glass styling may shift between iOS versions. iOS 27's Liquid Glass controls help.
- **Effort:** M.
- **Backend:** none.
- **New copy:**

  | English | Spanish |
  |---|---|
  | Starts in 2 h 15 min | Empieza en 2 h 15 min |
  | Ends in … | Termina en … |

  Both strings already exist on the dial.

### 4. Your week in hours, and a receipt for every shift

- **What it is:** the top of Time becomes a calm picture of the week.
  - One bar per day: hours worked (teal) against hours scheduled (dashed).
  - The week's total on the band.
  - Below that, the shifts with their state: on shift now, fix waiting, recorded.

  A tap opens a receipt. It shows the shift on the dial and on a 24-hour line, each punch the Clocker recorded, the
  break, the schedule it is measured against, where the week stands, and "Something's wrong? Ask for a fix".
- **Screens:** Time, in `TimeView.swift` and `TimeRows.swift`, with the receipt as a sheet. It reuses
  `PunchDetailSheet` and `CorrectionSheet`.
- **Why it puts NEVORA ahead:**
  - Competitors show hours as lists. Square and Connecteam add pay to the list.
  - A picture of worked against scheduled answers "am I on track this week" faster than any list.
  - The receipt answers "did my punch count", which drives clock-in complaints. When I Work's reviews, for example,
    complain about perimeter errors.
- **Risks:**
  - Trust: hours only, never pay. Pay stays on approved pay screens. Approval is per week in the hours data
    (`HoursWeek.status`), so the receipt says where the week stands. It never says who approved a shift.
  - Legal: no overtime or legal hour warnings. Those wait for the lawyer (gap report).
  - Accessibility: VoiceOver gets one element per day, for example "Tuesday, worked 6 hours 6 minutes of 6
    scheduled", and the Audio Graph comes with Swift Charts. Colour is never the only signal.
  - Reduce Motion: the bars don't rise.
- **Effort:** M.
- **Backend:** none. It uses the weeks Time already loads and the schedule it already reads.
- **New copy:**

  | English | Spanish |
  |---|---|
  | Still to work | Te falta trabajar |
  | Worked | Trabajado |
  | Scheduled | Programado |
  | Shift receipt | Resumen del turno |
  | Recorded by the Clocker | Registrado por el Clocker |
  | Week waiting for approval | Semana en espera de aprobación |
  | Something's wrong? Ask for a fix | ¿Algo no cuadra? Pide un arreglo |

  The Spanish follows the glossary: "ponche" for a punch, and "arreglo" as the existing word for a fix.

### 5. One motion and haptics system

- **What it is:** shared `NV.Motion` tokens in `App/Design/Theme.swift`.
  - Three durations (150, 250 and 350 ms) and two springs.
  - `.sensoryFeedback`: `.success` when the server confirms a request, a swap or a sent fix; `.selection` on segment
    and day changes; `.warning` on a failed send.
  - `contentTransition(.numericText())` on countdowns and totals.
  - A zoom transition from a card to its detail (a Schedule day, a Time shift, an open shift).
- **Screens:** app-wide, through `Theme.swift`, `Kit.swift` and `Components.swift`.
- **Why it puts NEVORA ahead:** the apps employees use daily (Uber, Starbucks, banking apps) confirm with touch, not
  only with text. Haptic confirmation is cheap and immediately felt. Competitors' release notes don't mention it.
- **Risks:**
  - Haptics fire only on a confirmed result, never on a tap that might fail.
  - Reduce Motion: the zoom becomes a crossfade, and numbers change without rolling.
  - The zoom transition has reported bugs on iOS 26 (forum 807208), so ship it behind a check, with the push
    transition as the fallback.
- **Effort:** S–M.
- **Backend:** none.

### 6. The dial as NEVORA's time language

- **What it is:** Jose's approved 24-hour dial becomes one shared component, `ShiftDial` in `App/Design/`, at three
  sizes.
  - Large on Home, as today.
  - Medium on Schedule day cards and receipts.
  - Small in the Dynamic Island, the widget, notifications and the glass bar.

  Wherever NEVORA shows a shift, it is the same teal arc with midnight at the top.
- **Screens:** Schedule, receipts, `Widgets/NextShiftWidget.swift` and the Live Activity.
- **Why it puts NEVORA ahead:** a recognisable shape you see everywhere sets a product apart, as Fitness rings do for
  Apple. No competitor has a visual signature for time.
- **Risks:**
  - Clarity: the dial is never alone. The times sit beside it as text.
  - Accessibility: at accessibility text sizes the small and medium dials hide, so the text carries everything. The
    dial is decorative to VoiceOver.
  - Familiarity: a day dial is less common than a list. The Clock app's bedtime dial is the precedent.
- **Effort:** S–M.
- **Backend:** none.

### 7. Control Center control, Action button and Siri actions

- **What it is:**
  - A Control Center and Lock Screen control ("Next shift", iOS 18 `ControlWidget`) that also works on the Action
    button.
  - Two action intents: "Ask for Friday off" and "Am I working Saturday?". On iOS 26+ they answer in an interactive
    snippet with a confirm button.
- **Screens:** Control Center, the Action button and Siri, through `App/Intents/`.
- **Why it puts NEVORA ahead:** none of the seven competitors mentions App Intents, Siri or Controls. NEVORA already
  has glance intents, so this adds the doing.
- **Risks:**
  - Trust: requests always confirm before sending. Siri answers say where the answer came from (voice guide, rule 7).
  - Spanish Siri phrases need a native check.
- **Effort:** M.
- **Backend:** none. It uses the existing time-off and schedule routes.

### 8. iOS 27 surfaces

- **What it is:**
  - The shift-day Live Activity laid out for StandBy and the landscape Dynamic Island.
  - An extra-large Home Screen widget that shows the week on dials.
- **Screens:** StandBy and the Home Screen.
- **Why it puts NEVORA ahead:** these surfaces are new in iOS 27 and early support is visible. They are low impact for
  most employees, so this one comes after 1.
- **Risks:** low. StandBy is dim at night, so it uses high-contrast tokens.
- **Effort:** S.
- **Backend:** none.

### 9. Shift pass in Apple Wallet (not recommended now)

- **Why not:** iOS 26 boarding passes show what Wallet can do. A shift pass would still need pass-signing
  infrastructure, go stale when a shift changes, and overlap proposal 1.
- **Score:** 9, below the bar.
- **Revisit:** if NEVORA ever issues employee IDs or store access.

## Depth and atmosphere (after Jose's feedback, December 8)

**Jose, on the prototypes:** "looks nice, but the fact that is just like a plane white background and nothing else, i
mean dont get me wrong i like it is clean but i dont know".

**The cause:** below the band, every screen is white cards on a flat `#F2F5F4`. Nothing has depth, and no single
thing pulls the eye. The prototype `p5-depth` shows the same Home five ways: as it is now, with A, B or C, and with
B and C together. All five use only Direction B colours, and text keeps AA contrast.

| Option | What changes | Effort | U | F | T | A | B | D | C | Co | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A · Atmosphere | The band's teal light carries down the canvas as a soft wash, and the dial's ring sits in the band as a 7% watermark | S | 1 | 2 | 2 | 2 | 1 | 2 | 2 | 2 | 14 |
| B · The band follows the day | One MeshGradient in `HeroBackground`: a warm coral glow in the morning, plain teal by day, deep teal with a cool glow at night, by the clock at the work location | S | 1 | 1 | 2 | 2 | 2 | 1 | 2 | 2 | 13 |
| C · One feature card | The screen's main card (on Home, the next shift) sits on deep teal with a lit rim and a glowing dial. The rest stay white | S–M | 2 | 2 | 2 | 2 | 2 | 2 | 1 | 1 | 14 |

**Recommendation:** B and C together, with A underneath if it still feels flat.

- **C does the most.** It gives each screen one focal point, as a Wallet card or a banking app's balance card does.
- **B makes NEVORA's colour feel alive.** It's tied to the thing the app is about, time, and no competitor does it.
- **C is your call.** It changes the surface of the dial card you approved today, though not its layout.

**Rules each option keeps:**

- No illustration on Home, and no glass on content.
- Reduce Transparency and Increased Contrast drop the glows: the band becomes the flat teal ramp, and the card becomes
  solid `#0A4744`.
- White text on the card stays well above 4.5:1.
- The dark-mode session's adaptive tokens apply. In dark mode, B's night light and C's card are already the natural
  styles.

**Files:** `App/Design/Hero.swift` (A, B) and a new `FeatureCard` surface in `App/Design/` (C). Both are shared, so
every Employee screen can use them.

### Built: B and C (Jose's pick, December 8)

**What changed in the app:**

- **B, the band follows the day:** `App/Design/Depth.swift` holds the three lights.
  - The Employee tabs (`MainTabs`) turn it on. Owner screens, sign-in and paused stay on the approved day band.
  - The light is read each minute by the phone's clock: morning 5 to 11, day 11 to 5, night after that.
  - A change of light crossfades over 1.2 s, or happens at once under Reduce Motion.
  - Pulling the page down shows the light's own top colour.
- **C, one feature card:** `featureCard()` gives Home's next shift and Time's "Right now" a deep teal surface.
  - The surface has a soft mint light, a lit top rim and a deeper shadow.
  - The pieces inside (header, dial, coworkers, actions, notes, status, skeleton bones) take their colours from a
    shared `SurfaceInk`. White cards keep the kit's exact tokens.
  - Home's loading placeholder is deep teal too, so nothing flashes white when the card arrives.
- **Accessibility:** Reduce Transparency and Increased Contrast drop the morning and night glows and make the card
  solid `#0A4744` with a firmer rim.
- **Debug launch argument:** `-nevora-hero-light morning|day|night` picks a light for screenshots and tests. It only
  works in Debug builds.

**The morning light, as built:** warm light laid over teal mixes to sage unless it's strong, and strong warm light
washes out the white bell, initials and battery that sit in that corner.

- The built glow is the mock's wide, low ellipse, started just above the screen.
- Measured white-on-band contrast in the Simulator:

  | Spot | Day (approved) | Morning | Night |
  |---|---|---|---|
  | Bell chip | 4.22:1 | 4.38:1 | 6.15:1 |
  | Initials chip edge | 3.27 to 4.37:1 | 3.31 to 4.61:1 | 4.19 to 5.97:1 |
  | Status bar corner | 4.70:1 | 3.84:1 | 6.95:1 |

- Morning matches or beats the approved band at every text spot. The status bar corner stays above the 3:1 needed
  for icons.
- The glow reads as a soft warm light in the corner, quieter than the HTML mock.

## What to build first

- **Now, with no backend work:**
  - 4, week in hours
  - 3, the glass bar
  - 5, motion and haptics
  - 6, the dial as a shared component

  Together they change how every Employee screen feels, and they reuse the approved dial.
- **In parallel:** the app side of 1, plus Codex's push-to-start and end-of-shift push.
- **After the APNs key:** 2. The open-shift and Updates features it rides on are already planned.

## Overlap with the clean-up branch

On December 8 at 20:40, `claude/emp-cleanup` had no commits past c62e7d197, only an uncommitted
`UITests/EmployeeTourUITests.swift`. The changes above touch shared files that a spacing and hierarchy pass is likely
to touch too:

- `App/Design/Hero.swift`, for 3
- `App/Design/Theme.swift`, `Kit.swift` and `Components.swift`, for 5
- `App/Screens/TimeView.swift` and `TimeRows.swift`, for 4
- `App/Screens/ScheduleView.swift`, for 6
- `App/Screens/HomeShiftDetails.swift`, where the dial moves into `App/Design/`, for 6

I'll check its branch again before building, and rebase onto it if it has landed.
