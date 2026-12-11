# Owner and Employee parity on the iPhone app (December 8, 2026)

Branch `claude/owner-app`, cut from `claude/ios-phase1` at `b7c83b164`. This maps every piece of tonight's Employee round
to the Owner side of the iPhone app.

**Jose's direction.** Owner goes "hand to hand" with Employee in quality, polish and design language. It doesn't copy
Employee's features. Every Owner feature answers what the owner of a small restaurant or shop needs:

- Is today covered?
- What needs my decision?
- Where are the gaps in the week?
- What are hours and cost?
- How are the team, the Clocker and the plan?

**Release sequence.** This is UI work, tested on local fictional stand-ins only. It goes to Development first, then a
combined test of Employee and Owner. It reaches main only after Jose approves.

Sources: `docs/handoffs/2026-12-08-overnight-master-checklist.md`, the Employee state notes for dark mode, clean-up,
premium and usability (`docs/handoffs/2026-12-08-*-state.md`), and `docs/product/employee-defects-2026-12-08.md`.

## 1. The Employee round, piece by piece

| # | Employee piece | Where it lives | Owner form | Decision |
|---|---|---|---|---|
| 1 | **Green dashboard feature card**: Next shift on deep teal, dial inside | `HomeView.NextShiftCard`, `Depth.featureCard()`, `SurfaceInk` | **Today** on Owner Home, on the same deep-teal `featureCard()`. A coverage ring has one arc per shift today: green when clocked in, amber when late or missing, light when still to come, dim when done. The number clocked in sits in the middle. Beside it: who's on, late or missing, against the schedule. Then the people who need a look, then the next decision, then "Today on Schedule". | **Build.** It replaces the glass strip on the band and the white "Clocked in now" card. The facts it held move into the card. |
| 2 | **Time-of-day band** (morning, day, night) | `HeroLight`, `heroFollowsDay` on `MainTabs` | The same band on every Owner tab. | **Build** in the premium step. Owners open the app before opening and after closing, so the light means the same thing to them. Sign-in and paused keep the day band. |
| 3 | **One feature card per screen** | Home (Next shift), Time (Right now) | Home only (Today). | Schedule, Requests, Team and More stay white. Each has a list or grid as its subject, not one focal fact. Employee's Requests and More made the same call. Schedule's status card holds four buttons, and the contrast audit misreads buttons on deep teal, so it stays white. |
| 4 | **Help from every tab** | `HeroTopBar(help:)`, `HelpView(role:topic:)` | Help on all five Owner tabs, each opening its own topic: Home (all), Schedule (`publish`), Requests (`requests`), Team (`team`), More (all). | **Build.** Before this, no Owner tab had Help on its band; Help was only a row on More. |
| 5 | **Main sheet button pinned at the bottom** | `SheetScaffold(action:)` | Owner sheets already use `SheetScaffold`: shift editor, publish review, Fill the week, decline note, Add person, Edit person, checklist editor, Clocker setup, invite code and Fix time. | **Check each** in the defect pass. Any primary action still inside the scroll moves into `action:`. |
| 6 | **"+1 day" on overnight ends** | `Format.endsNextDay`, `Format.nextDay` | Today card rows; week grid and day grid shifts; shift sheet; request and swap rows; open shifts; timecard entries. | **Build** wherever an Owner screen shows an end time. Today, only the day grid says it. |
| 7 | **Dark mode** (adaptive `NV.Color`) | `Theme.swift` tokens | All Owner screens. | **Fix the raw colours** found in Owner Home, Schedule, Team, Clocker setup and the invite code sheet (defect pass). |
| 8 | **`.inPlace` exits** | `.transition(.inPlace)` | Already common on Owner (more than 100 places). | **Check** the remaining raw `.animation(...)` calls (Day grid, Cover, Open shifts) and every conditional view without a transition. |
| 9 | **Skeletons in the shape of the content** | `ShiftCardSkeleton(feature:)`, `RowsSkeleton` | Today gets a deep-teal skeleton with a ring and two lines, the shape of the card it becomes. Needs you, This week and Hours keep row skeletons with the same row count. | **Build** for Home. Check the other screens in the defect pass. |
| 10 | **WeekPager** | `Hero.WeekPager` | Owner Schedule turns weeks on its own status card, and Timecards has its own arrows. | **Check and align** in the clean-up step: same glass circles, 44 pt targets and press feedback. |
| 11 | **CardGroup grouping** | `CardGroup`, `.rowCard()` | Owner More (Manage, account, app settings), a person's page, Plan. | **Apply** in the clean-up step where one-row cards stack. |
| 12 | **RangeTitle** | `Hero.RangeTitle` | Shift rows on Schedule's list, open shifts, requests. | **Wait.** `RangeTitle` uses `ViewThatFits`, which fails Apple's audit (hidden copies). The master checklist gives that fix to the main session. Owner adopts it once the kit fix lands, so the defect isn't spread further. |
| 13 | **No grey icon circles** | `RowGlyph` default fill (E-03), sheet close circle (E-21) | Every Owner row glyph without a tone, and every Owner sheet's close button. | **Kit fix, shared.** I asked the main session whether it fixes E-03, E-04 and E-21 in `ios-phase1`, to avoid two edits to the same kit lines. On the Owner side, no new grey circle is added: new Owner rows use a tone or no circle. |
| 14 | **Quick actions** | `HomeView.QuickActions` | Not copied. An owner's first moves are decisions and coverage, and those sit in Needs you and the Today card. | **Doesn't apply** as four round buttons. The Owner shortcuts are the rows in Today and Needs you. |
| 15 | **"Fix my time"** wording (P3) | `CorrectionSheet`, Home, Help | Owner sees these requests as **"time fixes"** ("correcciones de tiempo"). | **Match.** Owner rows say "time fix" in English. In Spanish they say "corrección de tiempo", the noun that matches the Employee's "Corregir mi tiempo". |
| 16 | **Freshness line and offline** | `FreshnessLine(updated:offline:)` | Already on Owner Home. | Keep. Add it under the Today card's data in every state that has data. |
| 17 | **Motion and haptics** | `Motion`, `.arrive()`, `.feedback()` | Home cards arrive in order. Decisions and publish already give haptics. | **Check** that every count change rolls, every list change uses `.inPlace`, and nothing moves under Reduce Motion. |
| 18 | **No `ViewThatFits` for text; no Dynamic Type caps** | Defect rule | Owner has `ViewThatFits` in Schedule (2), Requests, Timecards, Plan, Team availability, More and the Day grid. Team rows and the checklist editor use `minimumScaleFactor`. | **Fix** in the defect pass with a custom layout like `InlineOrStacked`. |

## 2. What the Owner needs that Employee doesn't

| Capability | Where on Owner | State tonight |
|---|---|---|
| Today's coverage: who's on, late, missing or still to come, against the schedule | Home, Today card | **New** (step 2). |
| Decisions: time off, swaps, can't work, time fixes, open-shift claims | Home (Needs you) → Requests, Open shifts | Exists. Home names the kinds and people (step 2). |
| The week's state: drafts, publish, days with no one scheduled, open shifts | Home (This week) → Schedule | Exists as seven day rows. It becomes a week chart with the publish state (step 2). |
| Hours: scheduled this week, worked so far, timecards ready to approve, people over their weekly limit | Home (Hours) → Timecards | **New** on Home (step 2). Cost needs pay rates the app doesn't receive (Codex handoff). |
| Build, fill and publish a week; copy last week; Fill the week; day grid drag | Schedule | Exists. |
| Find cover for a can't-work; open shifts and claims | Schedule, Requests | Exists. |
| History of decisions | Requests → History | Exists. |
| Team: add, invite code and QR, edit, deactivate, sign-in help, time-off balances, availability | Team, a person's page | Exists. |
| Timecards: approve one or all clean, fix time, add a clock-out, Clocker recovery | More → Timecards | Exists. Home links to it (step 2). |
| Checklists and the checklist editor | More → Checklists; Home when one is late | Exists. |
| Clocker setup (tablet code) | Home setup, More → Manage | Exists. |
| Plan and billing (App Store and web) | More → Your company | Exists. |
| Close the company | More → Close company | Exists. |
| Owner banner actions and widgets (approve from the Lock Screen) | Notifications, widgets | Exists. Not in this round's scope. |

## 3. Data the dashboard can't show yet

These need new backend data. They're listed in `docs/handoffs/2026-12-08-owner-dashboard-codex.md`:

1. **Labour cost.** Pay rates aren't in any Owner read. The Hours card shows hours only, and says so.
2. **Late minutes for people still not clocked in.** Today gives `late` and `lateMinutes` only after a clock-in. For a
   missing person the app works out minutes since the shift started from `startAt`, which is fine for now.
3. **Open-shift claims counted in Today.** These are read from the open shifts list, as the open shifts handoff already
   says (item 3).
4. **Worked hours across the company in one read.** Home reads the current Timecards week for this. A light
   `GET /owner/today` field (`weekRecordedMinutes`) would save the request.
