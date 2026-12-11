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
