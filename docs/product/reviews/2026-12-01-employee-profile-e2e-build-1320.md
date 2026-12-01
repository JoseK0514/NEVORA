# Employee Profile: end-to-end inspection, build #1320 (commit 13ef8bb277)

December 1, 2026. Requested by Jose: a complete E2E inspection of the Employee Profile with agents checking logic, bugs,
UI, and user-friendliness. Documentation only; no app code changed.

**Verdict: not ready.** One confirmed break of an approved product rule (email change), one confirmed accessibility
blocker (language switch), and a set of state, layout and copy problems. The basics hold: no layout overflow on any of
the 44 screens, no axe violations, every row opens the right page, validation and confirmations work.

## How it was checked

- **Build:** local production build of exactly `13ef8bb277`, fictional data only (Employee "Ana Rivera", Lead "Sofía
  Méndez", a coworker, two published weeks, one issued memo), memos, device alerts and passkeys switched on. The hosted
  preview was not used: no Employee credentials for it were available, and fictional data is the rule.
- **Browser:** 11 routes (Profile, Edit contact, Calendar, Device alerts, Passkeys, Password, Memos, memo detail,
  Privacy, Terms, Delete account) at iPhone 390 (WebKit), 320, desktop 1440 and 390 with 200% text, plus the Lead.
  Flows: every row and Back, contact edit (invalid phone, invalid email, save, coworker's email, discard), language
  switch (success and failure), calendar link (create, copy, steps, reset, turn off), device alerts, password errors,
  memo read and acknowledge, offline, slow loading, keyboard order. axe (WCAG 2.2 AA) at 390 and 1440.
- **Agents, in parallel:** logic and bugs (code), user-friendliness and copy (ux-designer), accessibility (code),
  visual design (ui-designer, on the 76 screenshots).
- Evidence: `/var/tmp/emp1320-ev/` (screenshots, `emp.json`) and `/var/tmp/emp1320-ev2/` (contact flow re-run).

## Blocking

1. **Email change takes effect immediately; no confirmation link** (logic agent, confirmed in the browser).
   `src/lib/data/employee-profile.server.ts:103-111` writes `contact_email` at once; the form says "Contact details
   saved." Jose's rule (Nov 30): phone saves directly, email only after the employee confirms a link sent to the new
   address. The browser run saved a **coworker's email** as Ana's contact email with no warning; nothing checks
   duplicates. The manager's person page then shows it. Note: an implementation of the confirmation-link flow
   (migration, token, mail, confirm page, tests) exists locally on `claude/employee-profile` in Claude's workspace and
   was never pushed; it can be adapted to this build.
2. **Language switch loses focus and is silent** (accessibility agent, confirmed in the browser). Pressing a language
   disables both buttons, so focus drops to the page; on failure the browser run ended with focus on `BODY`, and the
   status role is added in the same render as the text, so screen readers likely miss it. Same fix as the Owner
   Profile (`aria-disabled`, a "Saving…" hint, a permanent status region, focus back after reload).

## Should fix

**Logic**
- **Calendar page refreshes itself every 30 s and blanks the card** (`src/lib/calendar/client.ts:34,39`): provider
  steps collapse, focus is lost, and a just-created link vanishes after about 30 s with a confusing "can't be shown
  again" note. Keep the last status during background refresh; say up front how long the link stays visible.
- **Password change: any network or server error wipes the form** and tells the person to sign in with the new
  password, even when nothing changed (`password-change-form.tsx:90-97`, `copy.ts:15`).
- **Contact save has no time limit**; a hanging request leaves "Saving…" forever with Cancel disabled.
- **One slow access check hides the contact form mid-edit** (`private-document.tsx`, 4 s deadline every 8 s).
- **Phone numbers pasted with invisible characters fail** with "Couldn't confirm the save. Try again." (retry never
  helps); a 400 should read as an invalid phone. Only 10-digit US numbers and ASCII emails are accepted (confirm this
  is the intended rule).
- **Offline, Profile replaces every value with "–"** and hides phone, email, Edit and My memos, saying "offline"
  twice (browser). Other pages keep what was loaded, read-only; Profile should too.
- 409 conflict leaves no way forward; 401 drops typed values; memo download can return a raw 500; tapping the
  current language still reloads.

**Accessibility**
- Empty live regions are `display:none` (Passkeys, deletion "Copied"), so their messages are probably not announced.
- Busy states disable the focused control (Edit Save/Cancel, Password, Delete, Passkeys), dropping focus.
- Back from Calendar, Alerts, Password, Edit and Memos lands at the top of Profile (browser: focus on `BODY` after
  every Back); only Passkeys and Delete restore focus via their back links.
- Desktop back link is 32 px tall; the language segment is 36 px and doesn't grow at 200% text; px font sizes in
  `account.css`/`account-corp.css`; selected language barely distinguishable (about 1.1:1 thumb on track).
- Calendar "Get a new link"/"Turn off link" always announce "collapsed"; some caret rotations ignore reduced motion;
  Spanish cancelled passkey setup sends focus to the wrong place; "–" is read as "en dash".

**Visual** (ui-designer, from screenshots)
- **Edit contact and Change password have no band and no back link** on phones; every sibling page has them. One
  sub-page frame for all (band, back link at 44 px in one position).
- Memos pages use a different shell (no search, bell or avatar; different inset; no chevrons).
- Calendar link field clips the URL mid-line; calendar secondary actions are bare text on the canvas; messages float
  outside their cards and repeat what the card says.
- Device alerts error state has no main action (two outline buttons, one red) and repeats its message in a loose
  callout; desktop buttons stretch 766 px; desktop forms are 766 px wide (cap at 560).
- Errors appear above the buttons, not under their field; "Forgot password?" looks like a heading, not a link;
  saved state after Edit is a small grey line; button order differs between Edit and Password.
- Change password row has no icon circle, so its label is misaligned with Passkeys and Delete.
- Profile's loading skeleton doesn't match the page (jumps on arrival); Spanish memo date reads "12/01/2026".
- Memo status chip says "Sent"/"Viewed" (the sender's view); a memo on hold shows its error only after tapping a solid
  teal Acknowledge (the hold itself came from test data; the presentation still applies).

**User-friendliness and copy** (ux-designer)
- **Delete my account sits in Security right under Change password**, with "Ends your access to this workspace"
  ("workspace" is banned for employees). Move it to its own last card; sub-line "Your NEVORA sign-in, not your job".
- Phone and email rows disappear when empty; always show them ("Not added") and make each tappable to edit.
- Jargon without explanation: "Passkeys", "Subscription", "reset it later" (button says "Get a new link"), the alerts
  confirmation in system terms, "Your recovery email stays the same" (the employee never sees which email).
- The calendar page has two names ("Add shifts to your calendar" on More, "Add to calendar" on Profile).
- Delete account contradicts itself ("can't be undone" / "Contact support before it's processed" / "can't cancel it
  in the app").
- Spanish users get English policies.
- Smaller: "Display" card holds only Language; Time zone row adds little; alerts row doesn't say on/off; every-visit
  explanations; 15-character password hint without help; Sign out only on More; desktop lacks the phone's manager note.

## Needs Jose's OK (trust, legal or payroll wording)

Email confirmation copy; the alerts turn-off confirmation; the recovery-email line; the Delete account footer; whether
to translate the policies; whether to add profile photo, emergency contact and role (product scope).

## Worked well (confirmed in the browser)

- 0 px horizontal overflow on all 44 screen captures (320, 390, 1440, 200% text); axe: 0 violations at 390 and 1440.
- Every Profile row opens the right page (about 1.6 s each locally); Lead sees the same Profile.
- Keyboard order is logical with a visible focus ring on every control.
- Contact edit: invalid phone and invalid email each focus the field with a clear message; Save stays disabled until
  something changes; the discard guard ("Discard changes?") works; phone saves correctly.
- Calendar: create, provider steps, reset and turn off all ask first and confirm; "Copy was unavailable" falls back
  to manual copy (copy was blocked by the test browser, not the app).
- Password: empty, wrong current password and too-short new password each focus the right field.
- Slow loading shows the Profile placeholder, then "This is taking longer than usual" with Try again at 3 s.
- Offline, tapping Edit keeps the person on Profile; back online, the details return.
- Spanish: all screens switch, including sub-pages.

## Excluded as test artifacts

- Device alerts "We couldn't verify this device" on first visit: the test browser blocked service workers, which push
  needs. Recheck on a real phone.
- Memo "on hold": the test memo was inserted without the attendance record fingerprint.
- Clipboard blocked by the headless browser.

## Not covered

Real iPhone and Android, VoiceOver and TalkBack, real push alerts and real passkeys, the account deletion submit, the
hosted preview itself (no Employee credentials), and the lost-reply case for contact save (the request-hold pattern
didn't match the API path; the logic agent confirmed a retry with the same values returns "saved").
