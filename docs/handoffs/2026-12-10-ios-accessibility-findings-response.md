# Response to Codex's iPhone accessibility findings, December 10, 2026

This is Claude's answer to Codex's "NEVORA iPhone App Review handoff to Claude", which reviewed `ios-nevora` at `f90c11969`. It also covers two layout fixes Jose reported from his phone the same evening and the merge of three December 9 branches. All of this is UI work. No backend, API or legal copy changed.

## Release sequence

1. Development holds fictional data only.
2. The combined backend and app are tested there.
3. Jose approves promotion to main.

Nothing here went to main, development, TestFlight or the App Store.

## Source

- **Branch:** `claude/ios-phase1`, pushed to `ios-nevora`. The commit is named in the push note.
- **Merged on top of `f90c11969`:**
  - `b1355656a`: Codex's `ios-development-integration-20261209`.
  - `8b06cec6a`: `ios-invitation-associated-domains-20261209`.
  - `e7dfe2e59`: `claude/web-catch-up`. Its 15 conflicts were all in features `ios-nevora` already holds in newer form (checklists, offline Clocker, the Spanish planner, Owner self-approval), so `ios-nevora`'s side was kept.
- **Not merged:** `chk/codex/nextjs-critical-20261209`. Next 16.4.6 and its lockfile are already in `ios-nevora`, and that branch is based on main.
- **Environment:** Xcode Simulator, iPhone 17 (iOS 26), against the local fictional stand-ins. No real accounts, notifications or paid services.

## Findings and fixes

| Finding | What it was | Fix | Where |
| --- | --- | --- | --- |
| Pay: "Hours" in the switch, the employer-document note, the Pay subtitle | Apple's audit misreads white text on the band's glass. Measured on the screenshots: "Hours" 6.5:1 in light and in dark, the note 8.7:1, the empty-state text 9.6:1. | No colour change needed. The audit now measures each contrast reading on the screenshot and fails the test under 4.5:1. | `UITests/StubbedFeatureUITestCase.swift` |
| Pay: the stub viewer's Close | Real. The system navigation bar doesn't grow its words with Dynamic Type. | The viewer has NEVORA's own header. The payday title wraps at any size (title style, marked as a header). Close is the app's 44 pt close mark with the label "Close" ("Cerrar") and the Large Content Viewer. Still in place: `privacySensitive`, the screen-capture panel and the cover while the app is inactive. No share or print. | `App/Screens/PayViews.swift` |
| Pay: focus after closing | Not handled before. | The list row that was open takes VoiceOver focus again after the viewer closes (`AccessibilityFocusState`). The test checks that the row is on screen and hittable after Close. Device VoiceOver is still to confirm; see Gaps. | same |
| Pay: Spanish weekday | "Día de pago: Martes, 20 nov" | Lowercase in mid-sentence: "Día de pago: martes, 20 nov". | `App/Support/Format.swift` (`longDay(midSentence:)`) |
| Breaks: the inactive row "Rest · No set length · Off" | Real. Inactive rows were drawn at 70% opacity, which took the grey detail to 2.8:1 in light. | No dimming. "Off" is a status label (grey dot, words in ink2) beside the chevron. At accessibility sizes it ends the detail line instead, so Spanish "Descanso" never breaks mid-word. Time-off policies get the same treatment. | `App/Screens/OwnerPoliciesViews.swift`, `App/Design/Theme.swift` (`StatusChip.Tone.off`) |
| Breaks: the note under "Offer on Clocker" | Grey on the card, 4.96:1 in light. It passed, but by a thin margin. | Now ink2 (about 10:1 in light). | `App/Screens/OwnerPoliciesViews.swift` |
| Updates: the recipient name "Sofía Marrero" | Apple's audit misreads it. The name is ink on the card. Measured on the screenshots: 5.9:1 at regular text (the crop includes the muted initials), 17.6:1 at the largest text, 7.3:1 in dark. | No colour change needed. Covered by the measured audit. | — |

## Also fixed this evening (Jose, from his phone)

- **Owner Home, Today card:** the "+5" wrapped "+" over "5" and was hard to see in dark mode. It's now a face-sized disc on one line. The stand-in has a new nine-person day (`crowd`) to show it.
- **Times side by side at uneven gaps:**
  - Edit shift and Post an open shift: Starts and Ends are now rows, one under the other, with their times on one trailing edge. The tests check the vertical order and equal trailing edges.
  - Request time off, Part of day: From and To got the same treatment.
- **Reduce Motion:** the Hours/Pay switch, the shared two-way switch and the Part of day switch now move at once instead of easing.

## Tests

- Kit: 396 pass.
- Simulator UI tests, each run alone against its stand-in:
  - Earlier run: 22 of 22 pass. It covered all of PayStubs, OwnerPolicies and TeamUpdates, plus the schedule editor, open shifts, part of day, the Owner Home busy and dark runs, sign-in and the offline schedule.
  - New tests: the Pay viewer in Spanish at the largest text and in dark; the Breaks inactive row in dark and in Spanish at the largest text; the Updates detail in Spanish at the largest text and in dark; the Owner Home crowd day in light and dark. All 12 new tests pass, and so do the reruns on the final build: the crowd day, PayStubs 1, 4 and 5, and OwnerPolicies 1, 4, 5 and 6. The audits list each Apple contrast reading with its measured ratio, and none measures under 4.5:1. Readings are listed apart, not counted, in two cases: the greyed-out Save before anything changes, which is exempt from the contrast minimum, and text cut by the tab bar.
- **Offline schedule test:** it used to fake "no signal" by pointing the app at another address. Codex's merged change ties a session to the server that issued it, so that no longer works. The stand-in now has a `nosignal` mode that drops app requests on the same address. The app behaviour is correct.
- **Rams quick review:** run on the edited views. Two items were acted on: Reduce Motion now moves at once, and the "Off" label is announced as part of its row. Two were checked and left as they are: the Today faces already speak as one summary of the whole card, and 12.5 pt with `relativeTo` is the system's caption size.
- **Web:** `npx tsc --noEmit` is clean. `npm test` has 9 failures in 5 files. They fail the same way at `f90c11969`, before the merge, so the merge didn't cause them:
  - `layout.native`
  - `scoped-home`
  - `worker-enrollment-operator`
  - `manual-publication`
  - `clocker-roster`: 1 failure, down from 5.

  These are server-side tests, so they're for Codex.

## Gaps for Codex to rerun

- **VoiceOver on a real iPhone.** Simulator runs cover labels, targets and the audit, but they're not screen-reader proof. On the next signed build, check:
  - Time → Pay: open a stub, close it, and confirm focus returns to that stub.
  - More → Breaks and time off: an inactive row reads its name, detail and "Off".
  - More → Updates → a sent update: both groups read each name.
- **The `profile_stub.py` and `home_stub.py` stand-ins** live in Claude's scratch harness, not in the repo. The PayStubs, OwnerPolicies and TeamUpdates stand-ins are in `scripts/ui-checks/`.
