# iPhone review follow-ups, December 11, 2026

Claude's changes for the five iPhone items from the latest review: Availability drafts across a restart, checklist failures on Owner Home, reaching the rest of a long checklist day, account recovery guidance, and Schedule's first week. It also adds the app side of full sign-up in the app: tapping the verification email's link opens NEVORA's sign-up and confirms the email. Everything here is iPhone UI. No server route or contract changed.

## Release sequence

1. Development holds fictional data only.
2. The combined backend and app are tested there.
3. Jose approves promotion to main.

Nothing here went to main, development, TestFlight or the App Store. No real notifications, emails or paid services were used.

## Source

- **Branch:** `claude/ios-phase1`, pushed to `ios-nevora` on top of `5673e2600`. The push note names the commit.
- **Environment:** Xcode Simulator, iPhone 17 (iOS 26), against the local fictional stand-ins.

## What changed

| Item | Change | Where |
| --- | --- | --- |
| 1. Availability drafts after a restart | Unsaved edits are written to a file in the app's own container as they're made (atomic write, readable after first unlock, excluded from backup) and come back on the next launch. They belong to one Employee at one workplace: another person, or the same person at another workplace, never sees them, and they're deleted on read. They're dropped after 14 days, deleted on sign-out, and kept when the server ends the session, like requests waiting on the phone. A saved or undone edit leaves nothing behind. | `Kit/.../Stores/AvailabilityDrafts.swift` (new), `HoursStore.swift`, `AppModel.swift`, `NevoraEmployeeApp.swift`, `AvailabilityView.swift` |
| 2. Checklist failures on Owner Home | When today's checklists don't load, the freshness line turns amber ("Partly updated") and the For you note names them: "Today's checklists didn't load, so a late one may be missing." When requests or timecards failed too, the note adds a sentence for the checklists. The note now has a Try again button that reads again only what failed. A workplace without checklists, or one this Owner can't open, isn't counted as a failure. | `OwnerHome.swift`, `OwnerHomeCards.swift` |
| 3. Reaching the rest of the checklists | Employee Home shows the five most urgent (late first, then by due time, then done). See all sits beside the Checklists heading whenever there are more. It opens Today's checklists: a To do / All filter at the top, and, when the server has more pages, "N loaded so far" with Show more checklists right under the heading, not at the end of a long list. | `ChecklistViews.swift` |
| 4. Account recovery guidance | "I already have a link" opens "Paste your reset link" with how to use the link from the email and its 15-minute window. It no longer claims an email was just sent. Its button reads "Email me a new link". Only after a successful send does the sheet say "Check your email" with the sent-email note, and its button reads "Send another email". An expired link returns to the paste step without the sent-email note. | `AccountSheets.swift` |
| 5. Schedule | Empty week: the app reads last week in the background. If last week had shifts, Copy last week stays the main button. Otherwise (a new workplace's first week) **Add a shift** is the main button, Fill the week sits under it, and Copy last week shows as a second button only while last week hasn't been read, or if it couldn't be. Next-day end times now carry "+1 day" in Requests, Open shifts and the pending-request rows too, matching Schedule, Home and the editor. Shift times (Manage) stay same-day by design, and Coverage gaps come from them. | `OwnerScheduleView.swift`, `RequestsView.swift`, `OpenShiftsViews.swift`, `PendingViews.swift` |

| 6. Sign-up email link opens the app | When Mail hands the app `…/onboarding/verify?lang=xx#proof=…` (a universal link), the trial sheet opens by itself and confirms the email with the proof, as pasting does, then goes on to Your business. Only that path with a usable proof counts; anything else is still treated as before. Signed in, the link is ignored. Once the email is confirmed the link is spent and changes nothing. | `SignupStore.swift`, `NotificationRouting.swift` (LinkInbox), `RootView.swift`, `SignInView.swift`, `SignupView.swift` |

Spanish (Puerto Rico, tú) strings are added for every new line. Forgot password's two text links now have full 44 pt targets, and its Continue stays on (an empty or wrong paste says what to do).

## Tests

Kit: 403 tests pass (`swift test`), four of them new: a restart brings back the same person's Availability edits, someone else's or a 14-day-old edit is deleted rather than shown, sign-out deletes them, and the tapped sign-up link confirms the email once.

Simulator, iPhone 17 (iOS 26), one Simulator, fictional stand-ins:

- **New tests, all passed:** Availability keeps an edit after a restart and keeps nothing once it's undone; Owner Home with checklists failing (amber freshness line, the note, Try again clears it); checklists See all, then Show more at the top of the list; Forgot password with a link already in hand, then after a send; Schedule's first week at the largest text size in English and in Spanish; the sign-up email link opening the app at Your business.
- **Regressions, all passed:** Availability after Back, checklists in English and in Spanish at the largest size, Owner Home busy day, timecards failing, requests and timecards both failing, Schedule week navigation, create and edit a draft, Schedule in Spanish at the largest size, sign-in links, Fill the week and Fill the week in Spanish at the largest size.
- **Audit notes:** Forgot password's teal text links on the canvas are measured from the screenshot when the audit reads them across their whole 44 pt target (5.6:1 by the tokens). In Schedule's day strip at the largest text, a day half scrolled past the screen's side is listed apart as open.

The stand-ins gained `checksfail` (Owner Home), `firstweek` (Schedule), and recovery and sign-up verification answers (Employee profile).

## For Codex: full sign-up in the app

The app now handles the link; the association file still lists only `/activate`. Jose sent Codex the request: add `/onboarding/verify` to `src/app/.well-known/apple-app-site-association/route.ts` on the sign-up origin, deploy it, reopen QA sign-up with Jose's approval, and install the build on his iPhone.

## Still with Codex (backend)

Unchanged from `2026-12-10-ios-release-candidate-audit-response.md`: the Employee inbox read state for decisions and weeks, notification destinations, the Coverage overnight date filter, signup and AASA files, pay stub PDFs, the Owner PTO self-request, web manuals, and the production origin.

## Follow-up: cleaner email-link screens (Dec 11, 2026)

Jose asked for Check your email and Paste your reset link to be cleaner and more premium. All three paste screens (reset link, sign-up, invitation) now share one component, `App/Design/LinkFromEmail.swift`:

- What was sent sits as plain text under the title, without the icon note card.
- One card holds three numbered steps (open the email, copy the link, tap Paste) and Paste, the only solid button.
- The link field and Continue stay hidden until someone taps "Enter the link instead". An empty Continue puts the cursor in the field.
- Sign-up's resend countdown reads in grey instead of the faded disabled tint.

UI only; no server route changed. A debug-only launch switch, `-nevora-open-trial`, opens sign-up in UI tests on the single-host stand-in.

Tests, iPhone 17 Simulator, fictional stand-ins: Forgot password guidance, the sign-up email link, the sign-in links, sign-up's Check your email (new), and the reset and invitation screens in Spanish at the largest text (new) all pass. `FirstFlowUITests` (live Development with its mail folder) was updated for the extra tap but not run here.

## Follow-up: Codex audit of 143e62ebc, two iPhone UI items (Dec 11, 2026)

Codex audited `143e62ebc` (Development plus the iPhone rehearsal and English email templates). Every file this change touches is identical in `143e62ebc`, `01b3974d0` and ios-nevora `cdf54c2e2`, so the commit applies to the integrated candidate without conflicts.

**Small plan contrast.** Reproduced on an iPhone 18 Pro Max Simulator (iOS 27) with the 31-person fixture: `PlanUITests/test3TeamLargerThanThePlan` failed on Small's line, including on the contrast-only recheck. The row was drawn at 60% opacity, which pulled its grey detail under 4.5:1. The row is now full strength: the name is grey, the radio gives way to a glyph, Small stays disabled, and the reason reads in ink2 on its own line ("Your team has 31 people, more than this plan covers." / "Tu equipo tiene 31 personas, más de las que cubre este plan."). Team stays enabled and picked. A dark copy of the case, `test9TeamLargerThanThePlanDark`, checks that the screen is really dark before it audits. Both cases and `test6SpanishLargest` pass.

**Offline schedule times.** Both offline tests passed on the unchanged source on a compact iPhone SE (3rd generation) and the 18 Pro Max. Their contrast readings were taken after the text had scrolled away and are listed apart. The pictures still showed a real layout fault: in Spanish at the largest size the day label kept about a third of the row, so the time broke inside "a. m." on the SE ("9:00 a. m" with the period on the next line) and before the dash on the Pro Max ("12:00 p. m." then "– 6:00 p. m."). At accessibility sizes the day now sits above the shift on one line ("LUN 7"), and the time breaks only after the dash. The same `DayList` serves the live Schedule. Default sizes are unchanged.

Both offline tests now also check reconnection in place: with the signal back, Try again opens the app and its live Schedule. Test 1 still relaunches afterwards and confirms the saved copy is gone.

Results, fictional stand-ins, Simulator, iOS 27:

- iPhone 18 Pro Max: Plan test3 (light), test9 (dark) and test6 (Spanish, largest) pass. Offline test1 and test2 pass.
- iPhone SE (3rd generation): offline test1 and test2 pass. ScheduleUITests test0 (Spanish, largest) passes.
- `ScheduleUITests` test1 and test2 failed on the SE with one reading, the white "7" in the day strip on the band. The unchanged `cdf54c2e2` build fails the same way, so it predates this change. On the settled screenshot the "7" is white on #083E3C, 11.5:1; on the 2x SE the audit's 11 pt box around the narrow numeral misreads it. The Schedule suite now rechecks contrast alone and measures the screenshot, as the offline suite does: 4.5:1 or better is listed with its figure, anything lower still counts. Closed in the follow-up commit; all three Schedule tests pass on the SE and the Pro Max.
- Rams: 92/100, no critical findings. Its four notes were checked against the code and left as they are: disabled rows stay in VoiceOver as dimmed, the combined rows already read their status words, and the strikethrough and 11.5 pt weekday are older patterns.
- VoiceOver on a phone: pending. These are Simulator and audit results only.

Release sequence unchanged: Development with fictional data, then the combined test, then Jose approves main. Codex owns the backend, email, billing tests and release verification. The App Store upload stays on hold.

## Follow-up: independent release audit of bd8985e0a, two native issues (Dec 11, 2026)

Codex's independent audit ran `bd8985e0a` (Claude's Plan and Schedule commits over Codex repair head `e6b920e9e`). Every file this change touches is identical in `bd8985e0a` and ios-nevora `b17e96739`, so the commit applies to the integrated candidate without conflicts.

**1. Paused Plan in dark mode.** The app was not at fault. With the Simulator preset to Dark, the paused Plan renders dark (checked on the iPhone SE). The light screen came from the test: on iOS 27 Simulators, `XCUIDevice.shared.appearance = .dark` was dropped 3 times in 3 runs (`simctl ui appearance` read `light` throughout). In a suite run, `test3`'s tear-down also set the device back to Light before `test9` started, which undid the preset. The tests now:

- set Dark and check the screen, asking again up to three times. An app that ignored the iPhone's setting still fails the check that follows.
- cover the app's own Dark setting on the paused screen (`test10`, iPhone in Light, Appearance set to Dark from the paused screen's account section).
- cover Puerto Rico Spanish at the largest accessibility size in light (`test11`) and dark (`test12`).
- check that both plan rows stay inside the screen, and capture the eligibility rows in each appearance.

The Spanish largest-size run found a real layout fault on the iPhone SE: "Cubre tu equipo" was fixed to one line beside Team's text, which squeezed Team's price to one letter a line and pushed the whole paused screen wider than the phone (titles cut, no right margin). At accessibility sizes the status now sits under the price and wraps (`PlanRow`, `stacksTrailing`). Default sizes are unchanged.

**2. Checklists when the connection drops.** Home hid any checklist failure whose cause was "offline", on the assumption that the whole app was offline. When only the checklist read dropped and the rest of Home loaded, nothing was said. Now:

- Only checklists fail, including a dropped connection: Home says "Your checklists didn’t load." with Try again. The offline wording is kept for when Home itself can't reach NEVORA.
- A later page fails (drop or 503): the client keeps the pages that came back (`ChecklistsInterrupted`), with the cursor of the page that failed. Home says "Some of today’s checklists didn’t load. 3 loaded so far." with Try again. The list says "3 loaded so far. The rest didn’t load. Try again." and its filter counts 3. Show more carries on from the failed page, skipping any checklist already listed. A refusal, a paused workspace or a missing route still ends the whole read, as before.
- The whole app is offline: Home now shows "You’re offline. You’re seeing what loaded at 5:26 PM." above the saved content, and the freshness line still reads "Offline · Updated …". Before, only the freshness line said so.

What the client receives on a drop: the transport throws `URLError` (`networkConnectionLost` or `notConnectedToInternet`), which the client maps to `APIError.offline`. HTTP 503 maps to `.unavailable`. No response differs from the fixtures, so there is nothing for the API side.

Fixture modes added to the local stand-ins (scratch `employee_stub.py` and `staff_tasks.py`, not committed): `checklists-manydrop` (first page plus two cursor pages, then a dropped connection on every later page), `alloffline` (every non-test read drops), and `mineToday` in `GET /__checklists`. `checklists-many` no longer adds its 24 tasks twice.

Results, fictional stand-ins, iOS 27 Simulator:

- iPhone SE (3rd generation) and iPhone 18 Pro Max: `PlanUITests` test3, test9, test10, test11 and test12 pass. `TimeUITests` test12 (HTTP 503 then Show more to the last checklist), test14 (dropped first page, then Show more to all 26), test15 (dropped later page: 3 kept, a second drop keeps 3, then resumes to all 26 with no duplicates) and test16 (whole app offline, then back online) pass.
- After the layout fix, on the SE: test3, test6, test11 and test12 pass.
- Swift package: 405 tests pass, including three new checklist paging cases (dropped first page, dropped page two, 503 on page two).
- Rams quick review of the changed views: five notes, each checked against the code and left. Disabled plan rows read their reason through the combined label. Show more re-enables after any outcome. The offline glyph is the app's Phosphor icon.
- VoiceOver on a phone: pending. Physical-device checks for real loss of signal are pending too.

**App Store screenshots (iPhone with Dynamic Island, medium display slot).** Five 1206 × 2622 PNG files without transparency, iPhone 17 Simulator, status bar 9:41, fictional stand-ins: Employee Home, Schedule, Time, Owner Today and Owner Requests. They are in `reports/screens-2026-12-11-app-store/` in the UI readiness checkout (`claude/ios-employee-swiftui`). Known limit: they come from separate QA fixtures, so Employee Home shows a shift tonight while the Schedule picture shows Friday off. If the listing needs one consistent story, a dedicated screenshot fixture is a follow-up. Upload and submission stay on hold for Jose.

Release sequence unchanged: Development with fictional data, then the combined test, then Jose approves main. Codex owns the backend, signing, exact-source CI and App Store Connect.

## Follow-up: three UI issues from the Dec 12 regression (Dec 12, 2026)

**1. Team Updates, Send covered the Message field on the iPhone SE.** Reproduced: with the keyboard up while typing the title, the Message field sat entirely behind the Send bar, and a tap on it landed on the bar (`test2OwnerSeesWhoConfirmedAndSendsOne` failed on the SE: "Neither element nor any descendant has keyboard focus"). The shared keep-field-visible helper (`KeepFocusedFieldVisible`) now also brings the next field's first line (up to 52 pt) above the pinned bar when it follows within 80 pt, never scrolling the field being typed in out of view. Every sheet with stacked fields gets this, not only Write an update. The test now asserts that the Message field clears Send and its fade before it taps it.

**2. Locations, Save covered Close location.** Reproduced on the SE: at rest, Close location's top edge peeked under the fade and its center sat in the Save bar's padding, so a tap at the center hit the bar (`test1Locations` failed: "Close confirmation"). Close location and its tablets note now sit right under the fields, with the server's blockers under it and the setup card ("Before Fill the week can staff it") last. The tests' `reveal` helpers now require a control to clear the pinned bar's top, not only report hittable, and `test1Locations` asserts Close location is clear of Save before any scrolling.

**3. Automatic dark mode.** Effective appearance checked before touching the theme. The app is not at fault, so the theme code is unchanged:

- With the paused Plan screen open, `xcrun simctl ui <device> appearance dark` turned the app dark within 5 s, and it stayed dark (iPhone SE).
- With the iPhone in Dark: Appearance set to Light turns the app light; back to Automatic turns it dark again. Dark, then Automatic, stays dark. So no stale override is left after an explicit choice.
- On iOS 27 Simulators, `XCUIDevice.shared.appearance = .dark` is often dropped (see the Dec 11 section). If a run sets Dark that way, check the device with `xcrun simctl ui <device> appearance` before reading the screen. `PlanUITests` test9 and test12 retry and then check the screen itself.

Results, fictional stand-ins, iOS 27 Simulator, one Simulator at a time:

- iPhone SE (3rd generation): `OwnerSetupUITests` test1 and test6, and `TeamUpdatesUITests` test1, test2, test3 and test5 pass (test1 and test2 failed before).
- iPhone 18 Pro Max: the same six pass. Team Updates test2 failed once in its accessibility audit, which read three texts at 1.4–1.6:1 while the form was still scrolling to the Message field. The finished screen reads at full contrast and a re-run passed. The test now waits 0.7 s for that scroll to settle before the audit, and the check itself is unchanged.
- Regression on the SE for other forms using the same helper: Team Updates test2, Profile test1 and test3, Owner setup test5 and Time test9 pass. Profile test8 timed out at sign-in (the request went out, no tabs within 30 s) before any form; it is re-run with the next round. Phase2 test9 fails on the own-time-off note's contrast, the same finding as UI-15 in the overnight list, in a sheet this change doesn't touch; it is handled in the next round.
- Rams quick review (via rules): four notes. One applied (fields with no size are skipped when looking for the next field). Three were left, each checked: the focus reset before the Close dialog keeps typed text, Save's disabled state was already there with inline field errors, and text-change timing is unchanged from before.
- VoiceOver on a phone: pending.

Release sequence unchanged: Development with fictional data, then the combined test, then Jose approves main. Codex owns the backend, signing, exact-source CI and App Store Connect.

## Follow-up: signup finishing state and the overnight UI list (Dec 12, 2026)

**Signup (UI-17), `SignupView.swift`.** UI only. Kit, the backend, billing rules and contracts are unchanged.

- Password step: while Finish setup waits, both password fields, the requirement rows and Show passwords are disabled (one `.disabled(signup.working)` group), and `finish()` ignores a second call. A failure re-enables them with what was typed.
- A finishing notice under the button: "Finishing your company. This may take a few minutes. There’s no need to tap again." VoiceOver hears "Finishing your company. This may take a few minutes." when it appears. The busy spinner is named "Finishing setup". No hard one-minute promise, per Codex's timing note (the activation worker can need several minute ticks).
- Uncertain outcomes on the password step no longer say the password was rejected or that nothing exists. Offline: "Your password may already be saved. Connect, then finish setup again with the same password." Unavailable, unconfirmed or an invalid answer with no password reason: "We couldn’t confirm your password yet. It may already be saved. Finish setup again with the same password." An expired signup at setup or password: "If you already set a password, sign in with it. If not, start again with your email." A password the server names a reason for still says that reason.
- Closed signup at email entry: when availability is explicitly closed, the step shows "New trials aren’t open right now." with Check again, and I already have an account, before any email or consent field, and no step count. A failed availability check keeps the form and the existing problem panel, so errors stay distinct from closed, and the open path is unchanged. Signup and the policies stay native.
- Trial copy: "No card needed. If you choose a plan, billing starts that day." (was "Choose a plan any time before the trial ends", which read as if a charge could come at any point in the trial).
- I already have an account and Show passwords now take the whole 44 pt row (the audit found 18 pt targets).
- Shared `CommandLabel`: the button's words, faded out under the spinner or check, are now hidden from VoiceOver too, so a busy button no longer reads both its words and "Sending".
- IDs kept; new IDs `signup.closed`, `signup.haveAccount`, `signup.showPasswords`, `signup.finishing`. English and Puerto Rico Spanish strings added.

**Overnight observations from dbd86b4, reproduced first, iPhone SE (3rd generation), iOS 27:**

- UI-12, Adjust balance `adjust.hours` clipping: reproduced (Phase2 test4 counted "Text clipped" on the empty field). Fixed: the Hours field now uses the app's wrapping hint instead of iOS's one-line placeholder, as the Note field already did. Phase2 test4 passes.
- UI-13, History rows and Dynamic Type after scrolling: reproduced in Phase2 test1 ("History, scrolled"), but the frames the audit reports sit about 120 pt below where the rows are in the picture taken just before, the same growth artifact the test already notes for the lower third. At the largest Spanish size the date tile, names and details all scale (Phase2 test6 passes, picture `xxxl-es-04-history-scrolled`). No code change; the check still counts, so test1 still fails on it. Open as a measurement disagreement.
- UI-14, Home test21CantWorkSaysWhoReads: not reproduced tonight. The run at about 2 AM fails earlier, at "Tomorrow's shift in the picker", because the stand-in's shifts are placed relative to the clock. To recheck in daytime hours.
- UI-15, own time-off note and Fix saved confirmation contrast: reproduced in Phase2 test9 (three counted). Measured on the screenshots: 6.7:1 for both texts. As a test, both texts were switched to the primary ink (about 17:1); the audit still counted all three at the same frames, so the colour isn't what it measures. Moving the note 8 pt further from the button's glow made its finding drop to "full audit only" once, but the confirmation stayed. All of these changes were reverted; colours are unchanged and the check still counts. Open as a measurement disagreement.
- UI-16, Home Time week-range contrast at the largest Spanish size: Dark (test20) passes with no contrast finding; not reproduced. Light (test21Morning) failed twice at the sign-in paste menu, before the screen, so it is unchecked tonight. No colour change.

- UI-19, Schedule Day list at the largest Spanish size, "Volver a esta semana": reproduced (Phase4Schedule test4 counts one contrast finding at {{36, 189}, {175, 145.5}}, also on the contrast-only recheck). At the audit instant the reported frame matches where the words are in the picture taken just before it, so nothing moved. No field had focus and no keyboard was up. The week arrows (right) and the tab bar (bottom) don't overlap the words. Measured on that picture: 9.4:1, white on the teal band, in line with Codex's 8.65–11.14:1. No colour change; the check still counts, so test4 still fails on it. Open as a measurement disagreement. Seen in passing: at this size the wrapped words center under each other with the caret beside "esta"; a leading alignment would read better (not changed; it wasn't part of the ask).

**Results, fictional stand-ins, one Simulator at a time (iPhone SE):**

- `SignInUITests` test10SignupClosed and test9SignupCheckEmail pass. test11SignupFinishingLocksThePassword: the lock, the finishing notice, the uncertain-outcome panel, re-enabled fields and the final sign-in all pass. Its audit lists one finding apart, as open: the disabled Finish setup button while it waits, whose words are faded to zero under the spinner (WCAG exempts inactive controls; the words are hidden from VoiceOver). The password fields' "clipped" finding for a long password scrolling in its field is listed apart too. Every other check counts.
- `Phase2OwnerUITests` test4 and test6 pass; test1 (UI-13) and test9 (UI-15) still fail on the audit findings above. `Phase4ScheduleUITests` test4 (UI-19) fails on its one finding above.
- Rams quick review (via rules) of the signup changes: one note, left: Finish setup stays disabled until both rules pass, and the two live checkmarks right above it say which rule is missing (behaviour unchanged).
- VoiceOver on a phone: pending.

Release sequence unchanged: Development with fictional data, then the combined test, then Jose approves main. Codex owns the backend, Kit retry logic, signing, exact-source CI and App Store Connect.

## Follow-up: UI-20, Tablet name example at the largest text (Dec 12, 2026)

Clocker setup, Tablet name: iOS cut the field's own placeholder to one line ("Por ejemplo, M…" on the iPhone SE in Spanish at the largest size). The field now uses the app's wrapping hint, as Note and Hours do, so the whole example shows on two lines in English and Spanish. Typing, the one-to-three-line field, Return to finish, the 60-character limit, the error and the hidden-code behaviour are unchanged; the example is still the field's VoiceOver name.

Results, fictional stand-ins, my own iPhone SE Simulator (Codex's audit Simulators untouched): `Phase2OwnerUITests` test17SpanishLargestClockerSetup passes, with new checks for the example as the field's name and its second line. test15ClockerSetup passes the new English check and the whole setup flow, then fails its last audit on Owner Home's setup list ("Add your people", "Set up the Clocker", "Hide this list", contrast) after the sheet closes; that screen is not touched by this change and is open. Two earlier test17 runs stopped at the sign-in paste menu before the sheet. Rams quick review (via rules): two notes, left: the hint's meta font already scales with Dynamic Type, and the error clearing as you type is the existing validation behaviour. VoiceOver on a phone: pending.

Release sequence unchanged: Development with fictional data, then the combined test, then Jose approves main.

## Follow-up: UI-21, Write an update with Message active (Dec 12, 2026)

Checked on my own iPhone SE Simulator (Codex's audit Simulators untouched), `TeamUpdatesUITests` test2, three runs:

- **Position:** stable and expected. With Message focused, the form scrolls just enough to show the whole Message field above Send and its fade (the UI-1 fix: Message's bottom lands at the fade's top). That puts the "Ask them to confirm" card under the sheet's top edge, where the grabber crosses its first line. My three runs land at the same place as Codex's picture. It is the same view a person gets by scrolling the form by hand; nothing is covered that can't be scrolled back, and the toggle isn't what's being typed in.
- **Contrast:** all three runs pass, and the compose audit counted nothing. Measured on my screenshot at that position: "Ask them to confirm" 17.3:1, "Title" 16.0:1, the typed message 17.3:1. "They tap Got it…" reads 3.8:1 by its darkest pixel, which is anti-aliasing on small text; its colour, grey #6A7176 on white, is 4.96:1, and the audit didn't flag it. Codex's run recorded Title at 1.8:1, while Title in the same picture is near-black on the canvas. The shared audit measures each element's frame at audit time against a screenshot taken just before, so that reading most likely came from an element that moved in between.
- **Change:** no product change. The shared audit (`StubbedFeatureUITestCase.audit`) now writes the frame the audit gave next to each finding, so a counted reading can be checked against its screenshot. Nothing is excluded, and the counting rules are unchanged.
- **Optional polish, not done:** sheets have a 28 pt fade above the pinned button but none at the top, so text scrolled up meets the grabber with a hard edge. A matching soft fade under the grabber would touch every sheet and is a design decision for Jose.

Release sequence unchanged: Development with fictional data, then the combined test, then Jose approves main.

## Follow-up: UI-22, a readable Tablet name example (Dec 12, 2026)

- **Change:** a scoped token, `NV.Color.fieldHint`, set to the secondary grey (#6A7176 light, #9AA3A1 dark, #B7BFBD with Increase Contrast). `wrappingHint` takes an optional colour that defaults to iOS's placeholder grey, so only the Tablet name field in `ClockerSetupSheet` uses the new token. The other eight hints are unchanged. Wrapping, Return to finish, the 60-character limit, validation, the code's privacy and the single VoiceOver name ("Por ejemplo, Mostrador") are unchanged.
- **Contrast, from the colour values:** before, 1.74:1 on white and 2.37:1 on the dark card; after, 4.96:1 light, 6.61:1 dark, 9.11:1 dark with Increase Contrast. Typed text stays at 18.4:1, so the example still reads as an example.
- **On the screenshots:** the example now renders the same grey as "Solo tú ves este nombre." beside it. Simulator screenshots render tokens slightly lighter than their values (#111517 ink reads #151B1E), so a pixel read of the new grey gives 3.8:1 in light; Codex's 1.72:1 reading compares with 1.5:1 by the same pixel read before. Dark reads 7.1:1.
- **Tests on my iPhone SE (Codex's Simulators untouched):** `Phase2OwnerUITests` test17, Spanish largest text, passes in light and dark with the final build. The UI-20 check now waits for the name's error before measuring it, after one run read its frame mid-scroll. English test15 still passes its label check and still fails only on the earlier Owner Home setup-list contrast findings (open, unrelated).
- **Rams quick review:** five notes, none applied. The token now refers to `grey` instead of repeating its values. Hex tokens instead of an asset catalogue and sentence capitalisation in a tablet name are existing project choices. The opacity-hidden hint is hidden from VoiceOver and keeps the field's height. The 12 pt padding doesn't stop the field growing; the screenshots show two lines.

Release sequence unchanged: Development with fictional data, then the combined test, then Jose approves main.
