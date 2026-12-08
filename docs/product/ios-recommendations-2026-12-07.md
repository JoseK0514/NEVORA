# iPhone app: compliance, premium feel, buttons and next steps (December 7, 2026)

Direction checkpoint. Nothing here is built yet. Source: `ios-phase1` at `cc8f80bf1` (CI run 47930291012 green).
Three read-only reviews (Apple compliance, premium feel, button shapes), then I checked their main claims in the code.
Paths are under `native/ios-employee/` unless they start with `docs/` or `src/`.

Two facts that shape everything below:
- Employees don't clock in on the phone. Punches happen on the Clocker tablet, so the app uses no location and no camera.
- Your November 21 button decision (10 pt corners, 8 pt at the compact size, `DESIGN.MD:662`) never reached the iPhone.
  Every button there is still a capsule (`App/Design/Theme.swift:122`).

---

## 1. Apple compliance

Already in place and checked: delete account for both roles, privacy and terms links (sign-in, More, signup, plan
screen), price, period, trial, auto-renew wording, Restore Purchases, Manage subscription, privacy manifests in all three
targets, no tracking, export compliance key, Face ID string in both languages, debug options compiled out of Release,
push asked only after an in-app card, support email in the app, Xcode 27 and iOS 18 minimum (meets the 2026 and April 2027
SDK rules). Sign in with Apple isn't required (4.8: the app uses only the company's own sign-in). No messaging between
users, so the content-moderation rule (1.2) doesn't apply.

### Owner

| Gap | Rule | Where | Fix | Who |
|---|---|---|---|---|
| Deleting an Owner account doesn't warn that an App Store subscription keeps billing (only the "close company" path does) | Apple's account-deletion guidance | `App/Screens/AccountSheets.swift:309-320` | When billed through Apple, show "Cancel your App Store subscription" with a Manage subscription button before the password | Claude |
| Owners read "It doesn't end your job. Talk to your manager" | 2.3 accuracy | `AccountSheets.swift:317` | Owner wording for that line | Claude |
| No time frame after requesting deletion | Apple's account-deletion guidance (manual processes must say how long) | `AccountSheets.swift:271`, `App/Screens/SignInView.swift:82` | "We finish within 30 days and email you when it's done" (the policy already says 30 days) | Claude |
| App Review can't buy a plan: Subscribe opens only 7 days before the trial ends | 2.1 / 3.1.1 | `Kit/.../Models/Billing.swift:63` | Demo company whose trial is in its last 7 days (or paused) for the whole review, and say so in the review notes | Codex sets the demo data, Jose writes the notes |
| Help says timecards are web-only, but they're in the app | 2.3 accuracy | `App/Screens/HelpView.swift:71` | Update the topic | Claude |

### Employee

| Gap | Rule | Where | Fix | Who |
|---|---|---|---|---|
| No time frame after requesting deletion (same as Owner) | Apple's account-deletion guidance | `AccountSheets.swift:271` | Same line as Owner | Claude |
| Coworkers on the same shift see each other's name, position and times | 5.1.1 disclosure | `App/Screens/HomeShiftDetails.swift:127-170` | Make sure the privacy policy says so | Jose and counsel |
| A call-out reason can be "illness" | App Privacy label | `Kit/.../Models/ShiftChanges.swift:95` | Decide with counsel whether to declare it as Health or Other content | Jose and counsel |

### Both roles: before the first submission

1. **Release build has no server address** (`NevoraEmployee.xcodeproj/project.pbxproj:114`). A reviewer would see "This
   build isn't connected". Needs Codex's URL, then I set it for the archive.
2. **The backend must match the build.** This build includes QR invites (migration 0105); the deploy Codex was asked for
   pins an older commit. Either deploy the matching backend or archive the matching commit.
3. **Push for distribution**: confirm `aps-environment` is production in the exported build, and that push delivery is
   on for the review backend (otherwise don't mention notifications in the notes).
4. **iPad pass**: the app is iPhone-only, but Apple tests it on iPad in compatibility mode. I run it on an iPad simulator.
5. **Small text fixes**: the policy says "Open Profile" (the app says More), the review notes in
   `docs/native/app-store-review.md` are out of date, and a draft accessibility label says employees clock in.
6. **Before public release (not TestFlight)**: a production backend that accepts real App Store purchases.

### Your own App Store Connect steps (Jose)

- Confirm VELANI LLC enrollment is active, sign the Paid Apps agreement, add tax and banking.
- Create the app record (English plus Spanish), the subscription group with Small ($19) and Team ($29), each with a review
  screenshot, submitted with the first version.
- App Privacy answers (I'll give you the exact list), Privacy Policy and Support URLs that load publicly.
- The new age-rating questionnaire. Age assurance laws (Texas, Utah, Louisiana): 16 and 17 year old restaurant workers
  are realistic, so ask counsel whether NEVORA needs Apple's Declared Age Range.
- Availability: US storefront only for now (the "email us for more than 50 employees" line is fine in the US, risky
  elsewhere). EU needs trader status first.
- Review notes and two demo sign-ins (Owner and Employee). I'll draft the notes.

---

## 2. Premium feel

Already premium, so not repeated: tab page turn, week pager tilt, button spinner then check, one haptic per server
answer, Day grid drag with undo, swipe rows with VoiceOver actions, widgets, the On shift Live Activity, Siri and
Shortcuts, Approve from a notification behind Face ID, the illustrations, the system Liquid Glass tab bar.

### Both roles (small)
- **Illustrations fade in** as the brief asks (`App/Design/Illustration.swift`).
- **Numbers roll instead of jumping**: band figures, "Starts in", the Requests badge.

### Owner: build next
1. **Publish receipt.** After publishing, the sheet becomes a receipt: green check, "Schedule published", the week, and
   "8 people can see their changes" with their initials. Once per week, no confetti.
2. **Today chart on Home.** The web's approved Today card: two-hour bars, tap a bar to see who's on. Uses today's
   existing shift data.
3. **Zoom transitions.** A request opens out of its row; a person opens out of the Team list.
4. **One-time hints** for the hidden gestures: swipe to approve or decline, hold and drag in the Day grid.

Later: a Control Center control for Requests; a "Today's floor" Live Activity (needs backend).

### Employee: build next
1. **Time off approved moment.** The first time you open an approved request, its detail shows the time-off drawing
   (already drawn, unused). Never in the list.
2. **Zoom transitions.** A shift opens out of its Schedule row or Home card.
3. **On shift bar.** While clocked in, a slim bar above the tabs: "On shift · 2 h 14 min", opens Time. iOS 26 and
   later. I'd show you two rendered options first.

Later: the Live Activity shows the scheduled end and progress (needs backend), a "Next shift" control, Spotlight search.

### Avoid
Custom glass on cards or the band (harder to read over teal), confetti or "Great job", chains of haptics, approving from
a widget, a tab bar that hides on scroll (it hides the Requests badge), drawings on filled lists, animated gradients,
SF Symbols.

---

## 3. Pill buttons: my call

**Actions become rounded rectangles; choices and status stay as they are.**

- Every button you press to do something: 10 pt continuous corners (8 pt at 36 pt and smaller). That's Primary,
  Secondary, Quiet, Surface, Danger, the Paste button, and Team's "Add person".
- Stay pills: segmented switches (Waiting/Decided, All day/Part of day; Apple's own segmented control is a capsule and
  can't change), filter chips in History, the location menu, count badges on icons, drag handles.
- Small cleanups: the Owner Day/Week/People switch becomes a pill like the others; History's selected chip turns ink
  instead of teal (teal means "action"); Plan's "Fits your team" tag becomes dot plus words; the count inside the
  Waiting segment loses its bubble.

What you'll notice: Sign in (the teal button finally matches the fields above it), Approve/Decline on Owner Requests,
every sheet's main button, and Spanish at large text, where "Activar notificaciones" wraps into a neat block instead
of an oval. Hit areas don't change.

---

## 4. Overall

### Owner
- Align the Home band sentence with the web ("Clocked in 2 of 3 on shift now") when the Today chart lands.
- Re-check the one clipped line Phase 4 found on the refused-check screen.
- Re-run the Spanish signup screenshot test, which stopped at the email step.
- Bring over the web's "when to celebrate" check so the publish receipt shows once, only after the server confirms.

### Employee
- Use voice.md's title for the time-off moment: "Time off approved" / "Días libres aprobados".
- Check "Parte del día" at the largest Spanish text size; stack it if it wraps.

### Both
- The real-phone install and TestFlight are blocked only by Codex's Development URL.
- After the button change, re-record every screenshot set so the evidence is current (several are from before the band
  change).
- A 30-minute VoiceOver pass on TestFlight, since screen-reader coverage can't be claimed from code.

## Proposed order
1. **Batch A (now, about a day):** the Owner and Employee compliance text fixes, the button shapes, the two small
   both-role polish items. One push to ios-nevora with screenshots.
2. **Batch B:** the 4 Owner and 3 Employee build-next items, in that order, each with screenshots before it's pushed.
3. **When Codex's URL exists:** Release server address, iPad pass, phone install, TestFlight, review notes draft.
