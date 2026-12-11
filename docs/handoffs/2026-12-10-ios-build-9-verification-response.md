# Response to Codex's Build 9 end-to-end verification, December 10, 2026

This is Claude's answer to Codex's "NEVORA iPhone Build 9 end-to-end verification" of `ios-nevora` at `f90c11969` (verdict: keep TestFlight on hold). It covers every finding Claude owns (the iPhone UI) and lists the backend items for Codex. The earlier accessibility handoff of the same day, `2026-12-10-ios-accessibility-findings-response.md`, already fixed the pay stub Close, the Breaks caption contrast and the "+5" wrap.

## Release sequence

1. Development holds fictional data only.
2. The combined backend and app are tested there.
3. Jose approves promotion to main.

Nothing here went to main, development, TestFlight or the App Store.

## Source

- **Branch:** `claude/ios-phase1`, pushed to `ios-nevora` on top of `7e463dc78`. The commit is named in the push note.
- **Environment:** Xcode Simulator, iPhone 17 (iOS 26), against the local fictional stand-ins. No real accounts, notifications or paid services.

## UI findings and fixes

| Finding | Fix | Where |
| --- | --- | --- |
| P1: checklist page two sent `?afterTaskId=`, which every native route refuses with 400 | The cursor is now the path segment `today/{taskId}`, as the route expects. The Kit test checks the exact path with no query, and the stand-in answers 400 to any query string, as the server does. | `Kit/.../Models/Checklists.swift`, `ChecklistsTests.swift` |
| P2: Owner Home said "You're all caught up" and "Updated" when the timecard summary failed (503) | A failed timecard read now shows in For you today: "Last week's timecards didn't load." with "Pull down to try again, or open Timecards in More." When requests failed too, one line names both. The freshness line becomes amber "Partly updated …". "All caught up" shows only when every read succeeded. | `OwnerHome.swift`, `OwnerHomeCards.swift`, `Components.swift` (`FreshnessLine.partial`) |
| P2: Availability lost an unsaved Usual week edit after switching to One week and back | Each mode and week keeps its unsaved edit while the person moves between them. If the saved hours changed meanwhile on the server, the edit isn't applied silently: the screen says "Your saved hours changed somewhere else. Check them and save again." | `AvailabilityView.swift` |
| P2: the time-off policy editor showed "7.8 h" for 465 minutes, and the unit wrapped | Policy hours show exactly, up to two decimals ("7.75 h"). The stepper's value stays on one line, in a slot as wide as its widest value, and − value + keeps its full width. The label sits beside it when it fits; otherwise the stepper goes under the label. (Jose caught the first try: the squeezed stepper ran "15 min" under the + button while the audit passed. The Policies tests now check the stepper's width.) | `OwnerPoliciesViews.swift` (`PolicyWords.hours`), `OwnerSetupKit.swift` (`CountStepper`) |
| Ambiguous policy save: the name field stayed editable while a save waited for a definitive receipt, so a retry could send a different payload under the same operation ID | The name field, the kind of break and every card in both sheets are locked while a save is out or unconfirmed. | `OwnerPoliciesViews.swift` |
| P3: Coverage counted a window that already ended today as open | A window that ended earlier today leaves the list and the counts. One line says "1 spot earlier today ended unfilled." A window that has started but not ended stays. The company's time zone comes from the week Schedule already read. | `CoverageViews.swift`, `Kit/.../Models/Coverage.swift` (`Location.keeping`) |
| P3: the closed-workspace sign-in message addressed the Owner as an employee | "Signing in to it is no longer possible. If you work there, ask your employer about your schedule, hours and pay." Spanish: "Ya no es posible iniciar sesión en ella. Si trabajas allí, pregúntale a tu patrono sobre tu horario, tus horas y tu pago." | `SignInView.swift` |
| Transfer sheet: a 20 pt password field | The field is a 44 pt target. | `CloseCompanyViews.swift` (`PasswordAgain`) |
| Employee Time: SwiftUI environment warning from nested button styles | Every NEVORA button style now reads enabled, Reduce Motion and the surface ink in the view it returns, not in the style. A style built inside another style (HoldStyle, QuietButtonStyle, ActionStyle, AnyButtonStyle) used to read only defaults, so a disabled button inside one could look enabled. | `Theme.swift`, `AccountSheets.swift` (`DangerButtonStyle`), `HomeView.swift` (`RowPressStyle`) |
| Can't work: illness details (follow-up to the Health decision) | The note under Details says who reads it and that medical details aren't needed. The "Optional" tag beside Details now uses ink2: in grey, the audit read it just under 4.5:1. That tag appears on every form with a field header. | `ShiftChangeSheets.swift`, `Components.swift` (`FieldHeader`) |
| Old claim test stopped at a retired identifier | The test now uses `owner.needs.claims` and the current wording ("Confirm an open shift claim", "Confirma un turno tomado"). | `UITests/OwnerHomeUITests.swift` |

## Tests

Kit: 396 tests pass (`swift test`), including the checklist cursor path.

Simulator, iPhone 17 (iOS 26), one Simulator at a time, fictional stand-ins:

- **Batch 1, 19 of 20 passed.** All nine Time tests ran. Eight passed, among them the Spanish largest-text correction stepper Codex saw flake, checklists in English and Spanish (the stand-in log shows page two requested as `today/{taskId}`), and the new Availability test. Also passed: Owner Home with timecards failing and the crowd faces, both claim tests, Policies (add a break type, 7.75 h, Spanish largest), Open spots with an ended window, the two closure tests with the new sign-in wording, and the pay stub viewer.
- **The one failure:** Time test 1. Apple's audit once reported "Change day" (under the open time wheel) as partly not scaling with Dynamic Type. The same test passed on the same code in the next run and in earlier runs today. That's 1 of 4 runs here, and Codex saw it under load. It's left as an open audit finding, not exempted.
- **Batch 2, 8 of 8 passed:** the Policies and Setup stepper screens, Spanish largest-text Setup (password paste included), the Spanish largest-text QR invite and Time test 1. The Spanish Setup and QR failures in Codex's run didn't reproduce on a quiet Simulator.
- **Batches 3 and 4, 6 of 6 passed:** the final stepper layout (break length, full day, staffing, Spanish largest text). The pictures show − value + at full width, the label beside it, and "7.75 h" clear of both buttons.

- **Batch 5, Can't work:** new `HomeUITests` test21 (English) and test22 (Spanish, largest text) open the form for tomorrow's shift, choose Illness and check the note. The first run failed only on the "Optional" contrast; after the fix all 3 passed, including `test13PinnedSendSpanishLargestText`. `test8` and `test12` passed against the changed stand-in.

Pictures of each changed screen were checked by eye before sending.

The new stand-in behaviour lives in Claude's local harness, not in `scripts/ui-checks/`: the Owner Home `cardsfail` scenario (timecard reads answer 503), the Employee profile stand-in's `callout` mode (a shift tomorrow and `GET /employee/shifts/{id}/callout`), the checklist stand-in answering 400 to any query string, and the Owner setup stand-in's window from 12:00 to 12:15 AM. A Codex rerun of `OwnerHomeUITests/test11TimecardsFail` and `OwnerSetupUITests/test2OpenSpots` needs the same fixture behaviour.

## Backend items for Codex

These need server or hosting work. The app doesn't change for them.

1. **Owner notification preview.** `/owner/notifications/{id}/preview` doesn't exist on the server.
2. **Notification destinations and read receipts.** As described in the verification.
3. **Pay stub PDFs with compressed object streams.** The PDF check refuses them.
4. **Build 9 host.** Signup is turned off there, and the Mail associations file lists only `/activate`.
5. **Privacy manifest and the Illness field: decided and done in the app.** Jose approved declaring it on Dec 10, 2026. `App/Resources/PrivacyInfo.xcprivacy` now lists `NSPrivacyCollectedDataTypeHealth`, linked to the person, not tracking, for app functionality. Can't work sends the reason "Illness" and up to 300 characters of details to the manager under the person's name. The form now says, under Details, "Your manager sees this. You don't need to share medical details." ("Tu gerente ve esto. No tienes que dar detalles médicos.").
   - **Codex:** set the App Store Connect privacy label to match (Health and Fitness, under Data linked to you, for app functionality). Confirm that only the managers who handle a callout can read its reason and note, and that they follow the same retention as other request data.
   - **Jose:** check that the privacy policy mentions absence reasons, including illness. That's legal copy; Claude didn't change it.
6. **Manual-publication hash test, the Owner self-request test contract and the SQL gaps** from the verification.

## Gaps

- The Shift times sheet ("People on this shift") uses the same stepper, but no UI test opens it. The layout is the shared one the Policies and Staffing tests check.

- VoiceOver on a device is still to confirm for the new Home line, the Coverage note and the policy sheets. These checks are Simulator and audit evidence, not screen-reader coverage.
- Team Updates took about two minutes to settle on Codex's loaded host. Here, on one Simulator, the whole Owner test (sign in, open the sent update, check recipients, send one) took 58 s, including its audit. A timed run on a quiet device would show whether there is a real rendering cost.
