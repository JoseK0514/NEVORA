# iPhone app: Accessibility Nutrition Label, draft

December 7, 2026. Draft only, kept for a later release: Jose decided the label stays blank for the first release (Dec 7,
2026), with a VoiceOver script on TestFlight instead. Nothing here is entered in App Store Connect. Apple asks a developer to claim a feature only
when people can complete the app's **common tasks** with it. For NEVORA that means two lists:

- Employee: sign in, Home, see my schedule, clock in and out, request time off, ask for a time fix, and change my
  profile and password.
- Owner: everything above, plus Today, Requests (approve or deny), Schedule (add, edit, move, publish), Team (add,
  invite, edit, deactivate), plan and billing, and closing the company.

Release sequence: claims are entered only after Jose's hand checks below pass on the build Jose approves for the App
Store. Approval comes before any main merge, production promotion or submission.

## What to claim, and the evidence

| Feature | Draft answer | Evidence so far | Still needed before claiming |
|---|---|---|---|
| VoiceOver | Claim | Every control has a label, the custom controls have named actions (the Day grid's Duplicate, Move, Delete, Undo), and state changes are announced. Apple's accessibility audit ran on each state in the UI suites with no counted issues. | **Jose or a tester completes every common task with VoiceOver on, by hand.** The audit doesn't prove a flow is usable. |
| Voice Control | Claim if the hand pass passes | Visible labels match the accessibility labels, so "Tap Undo" and "Tap Show the code" work. | A hand pass with Voice Control on, at least sign in, clock in, approve a request and edit a shift. |
| Larger Text | Claim | Inter is scaled through Dynamic Type. The UI suites run in English and Spanish at the largest accessibility size (AX XXXL) with screenshots and the audit. At accessibility sizes the Day grid falls back to the list. | A hand look at 200% on the common tasks, with Jose's sign-off on the screenshots. |
| Sufficient Contrast | Claim | Direction B tokens meet WCAG AA for text. The audit's contrast readings count only when a contrast-only recheck confirms them; disabled controls are exempt. | Close any reading still listed as open in the last full run. |
| Reduced Motion | Claim | Motion goes through `withMotion` and `.motion`, which follow Reduce Motion. The Day grid drops lift, scale and shadow. Suites run again with Reduce Motion on. | Nothing beyond a full suite run on the approved build. |
| Differentiate Without Color Alone | Claim | States carry words or icons as well as colour (Draft, Changed, Late, the status notes). | A hand look at the Schedule and Today with Differentiate Without Color on. |
| Dark Interface | Don't claim | The app is light only by design (DESIGN.MD). | n/a |
| Captions | Not applicable | The app has no video or audio content. | n/a |
| Audio Descriptions | Not applicable | Same. | n/a |

## Gaps known today

- Owner Phase 3 surfaces (widgets, Live Activity, App Intents) aren't in the build yet. When they land, VoiceOver
  and Larger Text must be checked on them too before the label is entered.
- The audit has occasionally timed out on one screen. Those screens are reported as NOT AUDITED for text size and
  aren't counted as passed. Any such screen must get a clean run or a hand check.
