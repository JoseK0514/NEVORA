---
version: "nevora-direction-b-2026-11-08"
name: "NEVORA Workforce portal"
description: "Workforce scheduling, time and pay app. Current direction (November 8, 2026): Direction B for every surface: Owner, Manager, Employee and Lead on phones, tablets (768-1023, small desktop with the icon rail) and desktop; sign-in, recovery, activation, policy, 404 and public error pages; and the Clocker kiosk. Inter, teal #0B6E69 with the teal band, canvas #F2F5F4, white 22px cards, pills, Phosphor bold icons, light only. See the Current direction table below and the Direction B sections (approved mocks in docs/product/direction-b/). The Signature and clean-manager v3 tokens below are retained as the base layer and history; where they disagree with Direction B, Direction B wins."
colors:
  # Signature (superseded by Direction B, Nov 2026; tokens kept as the base layer). Full roles in SIGNATURE-SPEC.md section 3.
  sig-page: "#F7F6F3"
  sig-card: "#FFFFFF"
  sig-ink-1: "#161C1B"
  sig-ink-2: "#5F625E"
  sig-ink-3: "#6F6C66"
  sig-faint: "#B9B6AF"
  sig-rule: "#E8E5DF"
  sig-edge: "#E3DFD8"
  sig-track: "#EEECE7"
  sig-deep: "#0D3634"
  sig-mark: "#164B48"
  sig-sky: "#35B6EC"
  sig-mint: "#A9E2DA"
  sig-action: "#0B6E69"
  sig-action-wash: "#E3F0EC"
  sig-on-deep: "#FFFFFF"
  # Manager and Owner (clean-manager v3, src/app/app/premium-clean-manager.css) render --cm-tint #087571 over the Gusto base, with iOS greys.
  manager-tint: "#087571"
  manager-tint-press: "#06605D"
  # Gusto portal base layer (Batch 2 and U10 tokens in src/app/app/portal-gusto.css). Still loaded under both role shells and still the
  # B1 derivation default (derive.ts), but neither the Signature employee app nor Manager/Owner renders these as its own palette now.
  # The NEVORA wordmark itself never changes.
  primary: "#077572"
  primary-hover: "#055C5A"
  accent-strong: "#07605F"
  accent-wash: "#E7F3F2"
  masthead: "#1C4A47"
  background: "#FFFFFF"
  surface-inset: "#F6F7F8"
  text-primary: "#1C1C1C"
  text-secondary: "#5F6368"
  border: "#D7D9DC"
  hairline: "#ECEDEF"
  urgent: "#E1553F"
  # HISTORICAL (superseded): the 2026-10-10/12 blue sign-in palette. Sign-in moved to E4 (docs/product/specs/auth-premium/SPEC.md)
  # and then to Signature on 2026-10-20. No sign-in page uses these now; #0756D9 survives only in legacy portal stylesheets
  # under the Gusto override. Kept for history; do not use.
  login-blue: "#0756D9"
  login-blue-hover: "#003AAE"
  login-cyan: "#43CCFB"
  login-ice: "#F0FBFF"
  login-form-surface: "#FFFFFF"
  login-refined-canvas: "#F7F8FA"
  login-refined-field: "#F6F7F9"
  login-refined-divider: "#E7EBF0"
  login-refined-hero-ink: "#062959"
  auth-still-surface: "#F1F4F8"
typography:
  # Signature type roles (SUPERSEDED by Direction B, Nov 8, 2026; kept as history). The family is the platform's own system stack on the employee app and sign-in; the Clocker
  # and PIN bundle Inter ("Nevora Clocker"). Which one wins is a pending decision (SIGNATURE-SPEC.md section 11).
  sig-hero-word:
    fontFamily: "system-ui (SF Pro Display, Segoe UI, Roboto)"
    fontSize: "46px"
    fontWeight: 300
    lineHeight: "50px"
    letterSpacing: "-.04em"
  sig-hero-figure:
    fontFamily: "system-ui (SF Pro Display, Segoe UI, Roboto)"
    fontSize: "60px"
    fontWeight: 200
    lineHeight: "62px"
    letterSpacing: "-.045em"
  sig-headline:
    fontFamily: "system-ui (SF Pro Display, Segoe UI, Roboto)"
    fontSize: "40px"
    fontWeight: 300
    lineHeight: "44px"
    letterSpacing: "-.035em"
  sig-row:
    fontFamily: "system-ui (SF Pro Text, Segoe UI, Roboto)"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: "22px"
    letterSpacing: "-.012em"
  sig-callout:
    fontFamily: "system-ui (SF Pro Text, Segoe UI, Roboto)"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "20px"
  sig-caps:
    fontFamily: "system-ui (SF Pro Text, Segoe UI, Roboto)"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
    letterSpacing: ".13em"
  sig-tab:
    fontFamily: "system-ui (SF Pro Text, Segoe UI, Roboto)"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: "16px"
  # HISTORICAL: the roles below come from the 2026-10 orange/Inter reference and the blue sign-in. The employee app, sign-in and
  # Manager/Owner now use the system stack; JetBrains Mono is not a label face anywhere (it remains only for code and hex inputs
  # in a few Owner settings and payroll-export screens). Kept for history; do not use for new work.
  display-lg:
    fontFamily: "Inter"
    fontSize: "64px"
    fontWeight: 500
    lineHeight: "1.04"
    letterSpacing: "0"
  body-md:
    fontFamily: "Inter"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "1.6"
  label-md:
    fontFamily: "JetBrains Mono"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "1.2"
  # Shared Employee Login/Forgot access/New user account activation type roles; the display/body/label reference remains above.
  login-display:
    fontFamily: "Inter"
    fontSize: "clamp(42px, 4.5vw, 64px)"
    fontWeight: 500
    lineHeight: "1.04"
    letterSpacing: "-.03em"
  login-display-mobile:
    fontFamily: "Inter"
    fontSize: "21px"
    fontWeight: 500
    lineHeight: "1.2"
    letterSpacing: "-.02em"
  login-heading:
    fontFamily: "Inter"
    fontSize: "34px"
    fontWeight: 500
    lineHeight: "1.2"
    letterSpacing: "-.03em"
  login-heading-mobile:
    fontFamily: "Inter"
    fontSize: "30px"
    fontWeight: 500
    lineHeight: "1.2"
    letterSpacing: "-.03em"
  login-body:
    fontFamily: "Inter"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "1.6"
  login-field:
    fontFamily: "Inter"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "1.5"
  login-action:
    fontFamily: "Inter"
    fontSize: "15px"
    fontWeight: 600
  login-label:
    fontFamily: "Inter"
    fontSize: "14px"
    fontWeight: 500
  login-workspace:
    fontFamily: "JetBrains Mono"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "1.5"
  activation-hint:
    fontFamily: "Inter"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "1.5"
  activation-help-copy:
    fontFamily: "Inter"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "1.6"
spacing:
  base: "8px"
  gap: "16px"
  card-padding: "24px"
  section-padding: "80px"
  login-shell-gap: "28px"
  login-shell-gap-mobile: "20px"
  login-form-gap: "20px"
  login-form-gap-mobile: "18px"
  login-form-padding: "48px"
  login-form-padding-mobile: "28px 24px 24px"
  login-refined-form-padding: "48px 56px"
  login-refined-form-padding-mobile: "32px 28px 28px"
  activation-password-inset: "4px"
  activation-password-clearance: "64px"
  activation-secondary-gap: "28px"
  activation-secondary-gap-mobile: "24px"
rounded:
  # Signature radii (SUPERSEDED by Direction B, Nov 8, 2026; kept as history): cards 22, sheet top corners 28, pills full. Button radii are being normalised (SIGNATURE-SPEC.md 6.7).
  sig-card: "22px"
  sig-sheet: "28px"
  sig-pill: "999px"
  # HISTORICAL: card 18 / control 17 were the blue sign-in geometry. The Gusto portal base uses 12px cards and 8px controls
  # (portal-gusto.css); Manager/Owner clean v3 uses 10px cards and 12px buttons. Kept for history.
  card: "18px"
  control: "17px"
  pill: "9999px"
  login-access-link: "4px"
  login-refined-composition: "24px"
  login-refined-control: "14px"
  login-refined-symbol: "12px"
  auth-popover: "14px"
  activation-password-toggle: "13px"
components:
  # Signature components (SUPERSEDED by Direction B, Nov 8, 2026; kept as history). Full list, states and targets: SIGNATURE-SPEC.md section 6.
  sig-band:
    backgroundColor: "{colors.sig-deep}"
    textColor: "{colors.sig-on-deep}"
    padding: "22px 24px 62px"
  sig-sheet:
    backgroundColor: "{colors.sig-page}"
    rounded: "{rounded.sig-sheet}"
  sig-card:
    backgroundColor: "{colors.sig-card}"
    rounded: "{rounded.sig-card}"
  sig-cta:
    backgroundColor: "{colors.sig-deep}"
    textColor: "{colors.sig-on-deep}"
    typography: "{typography.sig-row}"
    rounded: "16px"
    height: "54px"
    width: "100%"
  # HISTORICAL: every login-*, recovery-* and activation-* component below is the superseded blue sign-in. Sign-in, recovery,
  # reset and activation now use the Signature .ap frame (auth-premium.css, auth-signature.css, activation.css). Kept for history.
  login-refined-composition:
    backgroundColor: "{colors.login-form-surface}"
    rounded: "{rounded.login-refined-composition}"
    width: "100%"
  login-refined-action:
    backgroundColor: "{colors.login-blue}"
    textColor: "{colors.login-form-surface}"
    typography: "{typography.login-action}"
    rounded: "{rounded.login-refined-control}"
    padding: "14px 18px"
    height: "54px"
    width: "100%"
  login-refined-field:
    backgroundColor: "{colors.login-refined-field}"
    textColor: "{colors.text-primary}"
    typography: "{typography.login-field}"
    rounded: "{rounded.login-refined-control}"
    padding: "12px 16px"
    height: "54px"
    width: "100%"
  login-refined-access-link:
    textColor: "{colors.login-blue}"
    typography: "{typography.login-label}"
    padding: "4px 0"
    height: "56px"
    width: "100%"
  card:
    background: "Use the surface token with subtle borders and HTML-matched shadow depth"
    radius: "Match the declared card radius token"
  button:
    background: "Use primary or accent colors for the main action"
    radius: "Use the control or pill radius based on the source HTML"
  # Shared login-* components apply to Employee Login, Forgot access and New user account activation only.
  login-composition:
    backgroundColor: "{colors.login-form-surface}"
    rounded: "{rounded.card}"
    width: "100%"
  login-form-card:
    backgroundColor: "{colors.login-form-surface}"
    padding: "{spacing.login-form-padding}"
    width: "100%"
  login-action:
    backgroundColor: "{colors.login-blue}"
    textColor: "{colors.login-form-surface}"
    typography: "{typography.login-action}"
    rounded: "{rounded.control}"
    padding: "14px 18px"
    height: "52px"
    width: "100%"
  login-action-hover:
    backgroundColor: "{colors.login-blue-hover}"
    textColor: "{colors.login-form-surface}"
  login-field:
    backgroundColor: "{colors.background}"
    textColor: "{colors.text-primary}"
    typography: "{typography.login-field}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
    height: "52px"
    width: "100%"
  login-access-link:
    textColor: "{colors.login-blue}"
    typography: "{typography.login-label}"
    rounded: "{rounded.login-access-link}"
    padding: "10px 0"
    height: "52px"
    width: "100%"
  login-access-link-hover:
    textColor: "{colors.login-blue-hover}"
  login-motion-toggle:
    backgroundColor: "{colors.login-blue-hover}"
    textColor: "{colors.login-form-surface}"
    rounded: "{rounded.pill}"
    padding: "0"
    height: "44px"
    width: "44px"
  login-motion-toggle-hover:
    backgroundColor: "{colors.login-blue}"
  recovery-assistance:
    textColor: "{colors.text-primary}"
    typography: "{typography.login-label}"
    rounded: "{rounded.login-access-link}"
    padding: "10px 0"
    height: "52px"
    width: "100%"
  recovery-receipt:
    backgroundColor: "{colors.login-ice}"
    typography: "{typography.login-body}"
    rounded: "{rounded.card}"
    padding: "{spacing.card-padding}"
    width: "100%"
  activation-action:
    backgroundColor: "{colors.login-blue}"
    textColor: "{colors.login-form-surface}"
    typography: "{typography.login-action}"
    rounded: "{rounded.control}"
    padding: "14px 18px"
    height: "52px"
    width: "100%"
  activation-action-hover:
    backgroundColor: "{colors.login-blue-hover}"
    textColor: "{colors.login-form-surface}"
  activation-password-toggle:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.activation-password-toggle}"
    padding: "0"
    height: "44px"
    width: "44px"
  activation-password-toggle-hover:
    backgroundColor: "{colors.login-ice}"
    textColor: "{colors.login-blue}"
  activation-assistance:
    textColor: "{colors.text-primary}"
    typography: "{typography.login-label}"
    rounded: "{rounded.login-access-link}"
    padding: "10px 0"
    height: "52px"
    width: "100%"
  activation-back:
    textColor: "{colors.login-blue}"
    typography: "{typography.login-label}"
    height: "52px"
    width: "100%"
  activation-back-hover:
    textColor: "{colors.login-blue-hover}"
---

# Current direction (November 8, 2026)

Read this first. The rest of the file is a dated history of approved refinements; where an older section disagrees with
this one, this one wins.

| Surface | Current design | Source of truth |
|---|---|---|
| Owner and Manager, phones and desktop | **Direction B** (approved Nov 5–6, 2026) | "Owner and Manager phones: Direction B" and "Owner and Manager desktop: Direction B" below; mocks 1–2 in [docs/product/direction-b](docs/product/direction-b/README.md) |
| Employee and Lead, phones and desktop | **Direction B** (approved Nov 6 and Nov 8, 2026) | "Employee phones: Direction B" and "Direction B for the remaining surfaces" below; mocks 3–5 |
| Tablets 768–1023, every role | **Direction B, Option B "small desktop"** with the icon rail | "Direction B for the remaining surfaces"; mock 6 |
| Sign-in, recovery, activation, Mobile Access, policy pages, 404, public error page | **Direction B** (teal band, lifted card; desktop brand panel) | "Direction B for the remaining surfaces"; mock 7 |
| Clocker kiosk | **Direction B**, the only kiosk look (Signature and `NEVORA_CLOCKER_UI_V2` retired) | "Clocker Direction B" below; mock 8 |

Direction B in one paragraph: a teal band (`#0C726C` to `#08504C`) carries the page title and its key figures in glass
tiles; white cards (22px radius, soft layered shadow) sit on the `#F2F5F4` canvas, overlapping the band's lower edge.
Inter throughout, ink `#111517`, grey `#6A7176`, Phosphor bold icons in tinted circles, pills for actions and chips,
48px+ targets, light only. Status colours: red stops you, amber means wait or check, green is done, teal is information.
The screenshot harness for checking it is in `tools/ui-scan/`.

## Product decisions, Dec 2, 2026 (Jose)

From the Dec 2 UX review (`docs/product/ux-review-2026-12-02.md`, 55 findings, all approved). These supersede the older
rules they name; anything not named stays as approved. Delivered in four waves; the tracker shows what has shipped.

- **Early clock-in (supersedes "A clock-in up to 90 minutes early is allowed" in the attendance rules below, the
  Dec 1 "nothing is inferred from an early punch" behaviour for display, and the Nov 18 zero-minute default for new
  businesses).** Anyone on the clock at the shift's location while their shift is running is shown as clocked in on
  Home, Things to do, Schedule and Team, with the real clock-in time, and is never listed as "Not clocked in". New
  businesses start with a 10-minute early clock-in allowance, changeable in time clock setup. Recorded and paid time
  stay exactly as punched. Which shift a punch shows on: a punch the tablet matched to a shift shows on that shift only;
  any other punch shows on each shift it overlaps that starts at most 90 minutes after the clock-in, and carries on to
  a later shift that starts at most 90 minutes after the earlier one ends (one punch through a split shift covers
  both). A forgotten punch from an earlier shift or day never marks today's shift clocked in, and an open punch never
  touches a shift that hasn't started.
- **Home.** The band reads "2 of 3 on shift now" (people on shift at this moment), not clocked-in over everyone
  scheduled today. In the Today card, people rows (late and not clocked in first) come above the hour chart; "Peak" is
  dropped; the chart uses two-hour bars. On phones, Today sits directly under Things to do, First-week setup folds to
  one row once started, and a cut list ends with a "See N more" row. The Owner's phone Home tab may carry one count.
- **Schedule on phones.** Opens on the full week scrolled to today, earlier days folded. One highlighted action per week
  state (nothing planned: "Fill the week"; draft: "Publish"; published: none). "Build week" is renamed "Set shifts
  needed" and moves to the ⋯ menu. Supersedes the Nov 28 "always from Monday" opening.
- **Open shift** means a place on a shift time that nobody fills, on every screen. Leftover uncovered minutes are a note
  on the day ("15 min uncovered at close"), never a to-do or a shift count. One name: "Open shift" / "Turno disponible".
- **Insights.** A published week always shows its scheduled hours. One line compares recorded with planned time
  ("83 h 42 min recorded · 6 h under plan"); the late clock-ins count returns only after the early clock-in rule ships.
- **Adding an employee.** The finish screen lists Send invitation, Set Clocker PIN and Add a shift; the person's page
  shows a missing Clocker PIN near the top; the next Employee ID is suggested when existing IDs are numbers.
- **Employee app.** Arriving from "Can't work" or "Swap shift" shows the shift chooser first; Requests has a "Can't work
  a shift" row; the Schedule tab's second "Shift requests" is "Extra shifts".
- **New owners.** First-week setup leads Home until the first schedule is published, and open shifts aren't counted
  before there is a team. Setup steps carry a one-line reason. Spanish uses "Localidad" for a location; the sign-in ID
  is "Employee ID" everywhere.
- **Kept as they are.** Clock-in stays on the tablet only; staff don't see coworkers' names (Nov 8 rule); the example
  week for trial owners and the Home "This week" card are later work.

### As built in Wave 2 (Dec 2, 2026)

- **Home.** The band's first figure reads "Clocked in 2 of 3 on shift now" (people on shift at this moment and how many
  of them have clocked in, from Today; no extra read). Today lists people first (not clocked in, late and still on the
  clock at the top), then the People and Scheduled figures, then the chart; "Peak" is dropped. Each chart bar covers two
  hours, is at least 24px wide with a mouse or trackpad and 44px on touch, and choosing one lists everyone scheduled in
  that block. Things to do keeps its 3-row cap on phones (6 on desktop) and ends with "See N more" / "Ver N más" when
  rows are hidden. Shortcuts read "Add shift", "Add employee", "Send update", "Review time off" ("Añadir turno",
  "Añadir empleado", "Enviar aviso", "Revisar días libres"); phone tiles wrap to two lines instead of using short names
  (replaces the Nov 20 one-line tile rule). Phone order: First-week setup, Things to do, Today, shortcuts until the first
  schedule is published; then Things to do, Today, shortcuts, setup. Once a step is done, setup folds on phones to one
  row, "N of 5 complete · Next: step".
- **Schedule week actions.** One highlighted action per week state. Nothing planned: Fill the week (teal in the phone
  row, white on the desktop band). Drafts or held changes: Publish (or Publish changes), with Fill the week beside it as
  a quiet button. Everything published: nothing highlighted; on phones Fill the week moves into the ⋯ menu. "Set shifts
  needed" (formerly Build week; "Definir turnos necesarios") and "Unassigned shifts · N" live in the ⋯ menu. An empty
  week offers no Review schedule.
- **Phone Schedule.** A plain visit opens the full week scrolled to today. Days before today fold into one "Earlier this
  week" row ("Mon–Tue · N shifts"; "Días anteriores") that unfolds them in place; folded days aren't rendered until
  opened. Today's heading carries a teal Today chip.
- **Desktop week by shift.** Row labels read "Needs N" ("Se necesitan N"). A tile shows its own hours as a second grey
  line on All day and Other shifts rows, and wherever the person's hours differ from the row's. The tile is still named
  by its visible words first.
- **Adding an employee.** The finish shows "<Name> added", "Next, get them ready to work." and the next steps as kit rows,
  each opening its existing flow: Send invitation (Owner, email given), Set Clocker PIN (Owner, the person isn't an
  Owner), Add a shift (person and location chosen). Open profile and Add another are quiet links under the rows; this
  finish has no filled button. The person's page says "No Clocker PIN yet" in the line under their name, from the page's
  own PIN read; a failed read says nothing. Add employee suggests the next Employee ID, editable, only when every
  existing non-Owner ID is a number (zero-padding kept).
- **Settings values.** Clocker PINs shows "N need a PIN" as an amber chip, or "Everyone has one"; Punch photos shows On
  or Off; Shift matching shows "10 min early". Each comes from the linked page's own read; a failed read leaves the value
  out. The Clocker group heading reads "Clocker, your time clock" ("Clocker, tu reloj de ponche").
- **Team search.** Changing the location or opening See all keeps the search; only Clear search drops it.
- **Insights.** The first card reads "{recorded} recorded · {gap} under/over plan" (no chip, no bar, no plus sign),
  compared day by day: a finished period whole, a period that runs to today only through yesterday ("… through
  yesterday"). With no published or readable plan it says why ("Not compared with the plan: …"), never 0 or a
  difference. A closed "By person" row lists each person's recorded time and plan difference. On phones the period
  switch is the band's glass track with a white thumb. Late clock-ins stay off.
- **Employee Requests (desktop).** Decided and Shift requests share one right-column box; Waiting spans no rows.

### As built in Wave 3 (Dec 2, 2026)

- **New owners.** While the Owner is alone (Today's team size is 1 or less), open shifts are not counted anywhere: the
  Home headline, the Open shifts figure, Things to do and the nav badge agree, and the shifts are listed under Later and
  done as "Open shifts this week" ("Turnos disponibles esta semana"). First-week setup is the first card and stays open
  on phones until the first schedule is published (replaces Wave 2's fold-after-one-step). Every setup step has a
  one-line reason. Spanish uses "localidad" for a location in setup copy (voice.md glossary).
- **Team and Timecards on day one.** While the Owner is the only person, Team shows one state card, "It's just you so
  far", with Add employee and, when import is on, a quiet "Import a staff list" link; search, location control, status
  filters and tools are hidden. Timecards for an Owner alone with no time shows "No hours yet" with "Set up the time
  clock"; the figures strip and approve cards are hidden. Established businesses are unchanged.
- **Employee "Can't work" and "Swap shift".** Arriving with that intent puts the "Choose the shift" card first under the
  week (phone and desktop), listing this week's shifts the action applies to; each row opens the existing shift panel.
  The prompt names the panel's row in quotes and says "Open the shift, then choose …". Requests has a "Can't work a
  shift" row. The Schedule tab's rows read "Shifts posted by management" (second line "Open shifts you can pick up") and
  "Extra shifts" ("Turnos extra"; "Ask for shifts in an upcoming week"); the page it opens has the same title.
- **Switched-off features.** One Direction B page for every switched-off feature and role: band title, one white card
  with the existing sentences and one "Back to Home" link (Owners also get "Turn it on in Settings").
- **Time off with no paid option.** No menu; one sentence: "Your workplace doesn't track paid time off in NEVORA. This
  request won't use a paid balance." The request sends what it sent before.
- **Help and sign-in.** Common questions add the tablet, wrong-schedule and forgot-to-clock-out answers (Owner only),
  each ending with a link to the page that fixes it. The owner's activation finish opens /login?activated=1; sign-in
  focuses the first empty field. Signup calls the ID "Employee ID" ("ID de empleado").

### As built in Wave 4 (Dec 2, 2026)

- **Open shift.** One rule on every screen and on the server: an open shift is a place on a shift time that nobody
  fills (people needed minus people assigned, per shift time per day; `src/lib/scheduling/open-shift-rule.ts`). Home's
  Open shifts figure, Things to do, the nav badge, the desktop week, the phone strip and Full week, and "A shift needs
  cover" reminders all read it. A shift time missing only its Lead or a position fills every place: it stays a to-do
  ("No lead scheduled at …"), not an open shift. Day totals count shifts people work. One name: "Open shift" / "Turno
  disponible".
- **Uncovered minutes.** Time inside a filled shift time that nobody works is a quiet grey caption on that day, not an
  open shift, a count, a to-do or a reminder: "15 min uncovered at close", "… at opening", "… , 2:00 PM–3:00 PM" or
  "… at N times" ("sin cubrir al cierre / al abrir / en N momentos"). Stretches under 15 minutes get no note. Publish
  checks still use the minute-based health (to align later).
- **Week tiles.** A tile's hours wrap only after the dash, which stays with the start time ("8:00 AM –" / "2:00 PM"),
  inside the tile; they don't use the no-wrap number style.
- **Not clocked in.** The person's sheet leads with "Find someone to cover" ("Buscar a alguien que cubra"), then Call.
  It opens the who-can-cover list inside the sheet for the rest of the shift (from now, rounded to 5 minutes, or the
  start; same location and position), with "Back to {name}". The person's own shift stays on the schedule ("{name}'s
  shift stays on the schedule."); nothing is recorded as an absence. No cover is offered with under 15 minutes left. A
  location-scoped Manager goes to the Find cover page.
- **Hasn't clocked in alert.** Owners and company-wide Managers get "Someone hasn't clocked in" 10 minutes after a
  published shift starts with no clock-in by the early clock-in rule: once per person per shift, on the urgent path
  (not held for quiet hours), withdrawn if they clock in or the absence is approved, expiring at shift end. Each scan
  takes the newest starts first and skips shifts already alerted. No names on
  the lock screen. A sixth alert switch, "Hasn't clocked in", default on. Tapping it opens Things to do › Not clocked in.
- **Notifications.** While the Notifications page is open, the bell uses the page's read instead of its own.

## Inspection fixes (November 15, 2026)

Source: the Nov 14 inspection, [docs/product/review-2026-11-14](docs/product/review-2026-11-14/README.md), and its fix
reports in `docs/product/review-2026-11-14/fixes/`. Jose asked for all fixes on Nov 14; the changes below are built and
wait for his review before any commit. Where an older line in this file disagrees with this list, this list wins. Each
item names the lines it supersedes; line numbers are from the file before this section was added, so add about 47.

- **One band.** Payroll and Pay no longer draw a near-black ("ink") band or top bar; every page uses the teal band.
  Supersedes the ink hero, band and top bar notes near lines 1378, 1419, 1432, 1450 and 1465.
- **Tablet rail (768 to 1023px).** An 80px rail with a short label under each icon, a tinted pill behind the current
  icon and one 20px badge style. Supersedes "labels as tooltips" and the 48px column (near 1523 to 1530, 1692 and 1916).
- **Buttons.** Every button class under Direction B is a pill, including `nv-btn`, `c-btn`, `q-btn`, `q-bs` and
  `wc-btn`. A kit button's hit area is at least 44px at any drawn height. Row actions use the tinted pill for Approve
  and Review and a quiet text button for Decline; a filled teal pill is the page's one primary.
- **Arrows in controls.** Keep each arrow fully visible with clear space on both sides. Reserve its width and a text
  gutter in selects, number fields and disclosure rows. Let long labels wrap or move controls onto another line.
  Check narrow layouts and enlarged text in both languages. Native numeric steppers must respond to pointer and keyboard input.
- **Contrast tokens.** `--b-field-edge` is `#838A8F` and also colours the row chevron. Grey text on any tinted fill
  uses `--b-grey-on-fill`. New `--b-amber-solid` `#B8760F` and `--b-green-solid` `#239A6D` for rings, bars and dashed
  edges. The bell's coral dot has a white ring. `--b-on-band-2` resolves to white inside glass tiles. Supersedes the
  values near 1376, 1382, 1470, 1679 to 1682, 1686, 1740 and 1756.
- **Phase 1 tokens (built Nov 15, 2026; see `docs/product/review-2026-11-14/fixes/phase-1/README.md`).** The Direction B
  stylesheets read them now. Type: eight roles with separate size and line-height tokens in rem, `--b-fs-*` and
  `--b-lh-*` (display 30/36, figure 24/30, title 20/26, title-sm 17/22, body 15.5/22, body-sm 14.5/20, meta 13.5/18,
  caption 12.5/16); `--b-type-*` are the same pairs for the `font` shorthand. 13px and 15px text folded into meta and
  body; 12, 14 and 16px stay as approved. Spacing: `--b-space-2` to `--b-space-64`, with `--b-gutter` (14),
  `--b-inset` (18) and `--b-inset-wide` (22) for horizontal insets; 6px and 10px are still literals. Radius: pill, card
  (22), field (14) and `--b-radius-small` (10). Elevation: `--b-elev-1`, `--b-elev-2`, a proposed `--b-elev-3` that
  nothing uses yet, and the glow, all in one shadow colour. Motion: `--b-dur-press`, `--b-dur-hover`, `--b-dur-exit`
  (150ms), `--b-dur-enter` (300ms), ease-out. Supersedes "five type roles" and "defined, adopt page by page" in the
  token notes further down. Sign-in reads the shared band, pill and focus tokens; the kiosk reads the palette, radius,
  elevation and motion tokens and keeps its own large type.
- **Icons.** Every Phosphor icon draws bold; fill marks a filled or current state. Nine duotone icons remain by
  exception. `src/test/phosphor-icon-weight.test.ts` fails when an icon has no weight.
- **The desktop and tablet frame (Phase 2, built Nov 15, 2026; see `docs/product/review-2026-11-14/fixes/phase-2/README.md`).**
  From 768px, every role. Tokens in `src/app/b-tokens.css`: `--b-frame-wide` 1080, `--b-frame-read` 812,
  `--b-frame-form` 560; `--b-band-short` 196, `--b-band-sub` 224, `--b-band-strip` 296, `--b-band-figures` 363;
  `--b-title-top` 88, `--b-title-top-back` 130.
  - *Title.* Its top edge is at 88 on a sidebar page and at 130 under a back link. Home's sits at 109 under the greeting.
  - *Band.* It ends at 196 (a title alone, with one sub-line, or under a back link), 224 (back link, title and
    sub-line) or 296 (a strip of tabs, search or a week stepper on the band). Owner Home keeps 383. The Employee tabs
    with figures (Home, Time, Pay, Requests) share 363. Desktop Payroll shows the title, the scope sentence and the
    tabs (Jose dropped the pay frequency and business line there on Nov 15, 2026; phones keep it), so Payroll, Time
    exports and Payroll settings end at 296 with their tabs at one height.
  - *Card to band.* On a sidebar page with a strip or figures, the first card overlaps the band by 52px. Under a
    back link, and on short bands, content starts 24px under the band.
  - *Width.* Work pages (grids, tables, a list with a right rail) fill the grid up to 1080px. Pages opened from them
    read in one 812px column, band action included. A form's field block stops at 560px (two halves of 272px with
    16px between), with its buttons on the block's right edge. A state card is at most 560px.
  - *Right rail.* Team uses Home's grid from 1024px (main 2fr, rail 1fr, 20px gap); tablets stay one column.
  - *Supersedes* the "860px column" comments in `owner-b-desktop.css` and the per-page band depths noted further down.
- **List rows (Phase 2).** Filled teal is the page's one main action. A button repeated on list rows is the tinted
  pill for the positive action (Approve, Pick up, Review, Acknowledge) and a quiet text button for the other (Decline,
  Close request): classes `b-rowact b-rowact--go` and `b-rowact--quiet` in `b-foundation.css`, or the kit's ghost kind.
- **Loading, error and offline (Phase 2).** A loading screen keeps the page's frame: its band at the page's height, its
  title, strip and card shapes, from one table (`src/components/owner-b/b-loading.tsx`); it does not animate. A failed
  page keeps the band at 196 with one 560px state card and one retry (`BStateScreen`, `BRouteError`). The offline line
  is one pill and is said once. On a page with a band (`BHero`) it is a glass pill inside the band, under the title,
  on every width (Jose, Nov 15, 2026; finding OW-008). A page without a band keeps the dark pill: at the foot of the
  window from 768px, above the tab bar on phones. It never sits between the top bar and the band. Employee Home still
  clears private rows when offline.
- **Owner and Manager screens (Phase 3, built Nov 15, 2026; see `docs/product/review-2026-11-14/fixes/phase-3/README.md`).**
  - *Area sheets.* New Owner and Manager rules live in one sheet per area, loaded after `b-foundation.css`:
    `owner-b-home.css`, `owner-b-schedule.css`, `owner-b-time-pay.css`, `owner-b-requests.css`, `owner-b-settings.css`;
    the shell's are in `owner-b-shell.css`. Do not append to `owner-b-desktop.css` or `owner-b-pages.css`.
  - *Counts.* One count pill everywhere (sidebar, rail, phone tab): 20px, teal, white 12/700. Red waits on an overdue
    number from the server. Home, Things to do and the badge show the same number: what can be decided today.
  - *Rows.* A row's title is the person; its sub-line is what and when. One 36px lead slot (avatar or icon circle).
    From 768px a request row carries its quiet and tinted buttons inline at 64px. Chips are 22px, 12/16, 600; a chip
    marks an exception, plain grey text marks the normal state.
  - *Icons on Things to do.* Amber waits on you, teal is information, grey is done.
  - *Right rail.* Payroll joins Team and Home on the list-plus-rail grid from 1024px.
  - *Schedule.* Coverage is one line with a bar in the grid head. Open shifts are one "N open" chip per day that
    opens that day's list under the row (`aria-expanded`; 44px on touch). Under 820px of card the grid drops avatars.
  - *Closed pages.* One state card: whose page it is, the reader's own part, one tinted next step. The holder is a
    48px circle.
  - *Forms.* One error style: 16px bold warning glyph, red 13.5/18, no closing period. A locked value shows its
    reason beneath it. Save appears after a change.
  - *Shell.* The current sidebar and rail icon is drawn filled. Pages opened from the account pill light nothing and
    the pill takes `aria-current`. Under 1024px Owners and Managers have the labelled rail only (no toggle).
  - *Supersedes* the red count badge, "light Home" for account pages on tablets, and the per-day open-shift time
    chips on the Owner grid noted further down.
  - *Jose's thirteen decisions (Nov 15, 2026).* Listed in the Phase 3 README under "Decided". The rules they set:
    timecards of an open period are one card, "Pay period still open", with the day approval opens on a line under its
    heading. After a save the reviewer moves on with "Next timecard"; nothing advances on a timer. A time range is short
    on a phone ("3–4:30 PM") and full from 768px ("3:00 PM – 4:30 PM") on Home and Things to do (`BWhen`), as the
    Schedule's day list already was. A folded
    notification opens in place and lists each notification, each read on its own. One bell, in the top bar, for every
    role (no Notifications entry in the Employee sidebar or rail). My pay has no back link from 768px. Under "Shift
    lead": "Must be an Owner, Manager or Lead."
- **Employee and Lead Home: Your week (built Nov 21, 2026; waits for Jose's review).** A white card, "Your week": the
  week's hours day by day as seven bars (`src/components/employee-b/home-week.tsx`, rules at the end of
  `employee-b.css`). A bar is as tall as the day's hours against the week's longest day; teal is time worked (the Time
  tab's own records read, already on Home), the teal tint with its edge is what the published schedule still holds, a
  day off is a short grey stub. Each value is written over its bar (ink when worked, grey when only scheduled), today's
  weekday is the tinted pill, a key names the two fills, and the header links to the timecard when Time is on. No new
  read: without the hours read the card shows the schedule alone, and a week with no shifts and no time shows no card.
  The bars are decorative; each day is one sentence for screen readers. The fill moves (300ms, ease-out) only without
  reduced motion.
  - *Layout.* Your week sits over Coming up in the right column (`.eb-side`), so an Employee's Home uses the Lead's two
    columns from 768px: the shift and Things to do on the left, the week on the right. Phones: shift, Things to do,
    Your week, Coming up. A Lead's column is Today's team, Your week, Coming up.
  - *Supersedes* "Things to do in the right column" for an Employee's desktop Home (near D3 and the Nov 8 Employee
    desktop notes).
- **Clocker on phones: compact band (built Nov 21, 2026; Jose asked for it).** Under 600px the band holds the same facts
  in fewer rows: the date stands beside the clock at the band's right edge (two short lines where it must wrap), and
  the place and the tablet's state share a row where both fit and wrap where they don't. The pills are 34px. At
  390x844 the whole PIN step (keypad, Continue and the language switch) now fits the screen without scrolling. Tablets
  and the landscape side band are unchanged. On the receipt, the saved time ("1:41 AM") never splits across lines.
  Rules: the `@media (max-width: 599px)` block in `src/components/clocker.module.css`. *Supersedes* "the location pill
  and date under it" for phones only (Clocker Direction B, Layout).

- **Employee, Lead and Clocker final polish, round 1 (built Nov 20, 2026; waits for Jose's review).**
  - *Home's shortcuts.* The Owner Home's tiles on an Employee's and a Lead's Home: white, 56px, the 36px teal-50
    circle, two across. Time off (opens the request form), Can't work and Swap shift (Schedule asks for the shift),
    Fix my time. Time off shows only while its module is on, Can't work and Swap shift only while shift swaps and
    cover are on. Phones: under Things to do. From 768px: the top of the right column, over Your week
    (`home-b.tsx`, rules at the end of `employee-b.css`).
  - *Home's Right now.* Still clocked in after today's shift ended is its own card, "Right now", first on Home (the
    amber callout, as on Time, with a "Time" link). It leads the left column from 768px and spans a tablet's width.
    The shift card under it stays about the shift ahead and says only where to clock. Supersedes the callout inside
    the shift card (Phase 9, spec 1.4).
  - *A week to confirm is named in its title.* In Notifications a schedule that waits for confirmation reads
    "Confirm the week of Nov 23" (Spanish: "Confirme la semana del 23 nov"), and the line under it keeps the shift
    count only, so several weeks waiting are different rows. Without a week the title stays "Confirm your schedule".
  - *Time's right column.* On desktop, Last week and Your correction requests are one column (20px apart) beside Right
    now and the week; the second card no longer waits for the left column's row. Tablets and phones are unchanged.
  - *Secondary buttons.* On Employee and Lead screens and on the Clocker a secondary button (Shift details, Try
    again, Refresh, Done, Stay on break) is the tinted pill, as on Owner pages. The grey fill is the disabled pair
    only (the Clocker keypad keeps its grey keys). Supersedes "Employee and Lead pages keep the grey secondary until
    their own pass" and the Clocker's grey "Done".
  - *Segments on touch screens.* A segment's link is its 36px thumb in the 44px track; the 48px touch floor for links
    does not apply to it (the track is the target).
  - *Clocker.* On a portrait tablet the status pill starts on the band's left edge. "This screen clears after 30
    seconds." keeps 12px above it everywhere.
- **Premium pass: the kit's notices, buttons, labels, counts and marks (built Nov 21, 2026; Jose's board picks 1A, 2B,
  3A and 4, `.ui-work/emp/board`; all roles and the Clocker).** Colour lives in one small mark; words are ink.
  - *Secondary and row buttons (1A).* White, one hairline and a soft lift, ink words (`--b-btn-surface`,
    `--b-btn-surface-ink`, `--b-btn-surface-edge`, `-hover`, `-press` in `b-tokens.css`): the kit's `ghost` and
    `quiet` buttons, a row's positive action (`b-rowact--go`), the older secondary (`nv-btn`) and the Clocker's
    secondary. The tinted teal-50 pill is retired. Grey is the disabled pair only (the Clocker keypad keeps grey keys).
    The teal primary keeps its glow, gains a light top edge and presses to `--b-teal-press`. Supersedes round 1's
    tinted secondaries, "Pick up … is the tinted pill" and "Approve is always the teal pill".
  - *Notice (3A).* `BCallout` has no box: the meaning's duotone glyph in a 36px circle of its tone's tint, the title in
    ink 600, the body in ink2, one action. The card's inset places it. One line centres on the circle. A note that
    arrives after an action fades up 4px while its mark settles. The Clocker's note is the same with a 40px circle.
    Supersedes "a tint with a 1px edge in its tone" (Phase 9, spec 2.2).
  - *Icons in circles (4).* A glyph that stands in a circle (`BIcon`, a notice's mark, the Clocker's rings, action
    circles and notes) is Phosphor's duotone cut. Navigation, buttons and bare glyphs stay bold; the tick stays bold.
    "No connection" in a circle is NEVORA's own glyph (`b-glyphs.tsx` `OfflineGlyph`): the Wi-Fi fan cut by one clean
    stroke, arcs stepping down in strength.
  - *Status label.* `BChip` has no pill: one 6px dot in the tone's colour (or its tick or stop glyph), then the words
    in ink2 600. On the band a chip keeps its white pill. The Clocker's state (Off clock, Clocked in, On break) is the
    same: a dot and ink words. Supersedes the tinted chips with a 1px edge.
  - *Counts (1A, 2B).* A count beside a title is a grey numeral (13.5/18 600), no circle. In a segment it is the
    label's colour at 62% (12.5px 600); a count that waits on the person keeps one amber dot. Supersedes "a 20px count
    pill" (NV-103) and `BCount`'s teal pill.
  - *Facts between hairlines (Jose's facts pick).* A small block of facts has no grey panel: it sits between two
    hairlines with 12px of air. On the Clocker, the two figures on Clock out?; in the swap, cover and can't-work forms,
    the shift and the teammate the request is about.
  - *Request time off's toggle.* All day / Part of day keeps its 36px thumb inside the 44px track on touch screens.
  - *Button shape (Jose's pick, Nov 21, 2026; board option C).* Every button has 10px corners (`--b-radius-btn`), 8px
    at the compact 36px size (`--b-radius-btn-sm`), in place of the pill: the kit's buttons, row actions, the older
    secondary, Employee form buttons and the Clocker's buttons and language button. Chips, segments and their thumbs,
    icon circles, avatars, the search field, counts, shortcut tiles and the back circle keep their shapes. Supersedes
    "every button, chip and segment thumb on B surfaces is a pill" for buttons (B1).
  - *Label in name.* A control's spoken name contains the words it shows: the Clocker's language button is "Español,
    switch language to Spanish" ("English, cambiar idioma a inglés"), the phone avatar "More, James Ortiz, JO", and
    the desktop account button's initials are drawn by CSS beside the visible name. A Clocker break choice is named
    with its second line too: "Start Meal break, Suggested: 30 min".
  - *The Clocker's done mark.* A recorded punch, a recorded photo punch and a connected tablet show the app's one done
    mark (BDoneMark's disc and tick, from the same tokens, drawn by `DoneTick` because the kiosk is outside the app
    shell): 96px on a receipt (72px on small screens), 64px on the setup card. It settles, draws its tick and sends one
    ring once; a tablet that was already connected is still; reduced motion is a fade only. Supersedes the kiosk's
    Phosphor check on a darker green disc and the setup card's outlined green ring.
  - *Swap with no one to choose.* The Swap shift form never shows its question over an empty list or a Send button that
    cannot be pressed. In place of the list it says which answer it is: "No one to swap with right now" (grey note, with
    "Offer this shift for cover instead" when cover is allowed) or "Teammates' shifts couldn't be checked" (amber note,
    "Check again"). Both say the shift is still yours.
  - *Micro-interactions.* A row that opens leans its chevron 2px on hover and press and settles its icon circle to 94%
    while pressed; a shortcut tile does the same; buttons ease their shade and lift in 150ms. Transform and colour only,
    nothing plays by itself, all off under reduced motion.
- **Employee and Clocker final polish, round 2: the audit's remaining findings (built Nov 21, 2026).**
  - *Home.* A swap or cover request that waits for your answer is amber with "Needs your answer". Under 360px a
    deadline reads "By Nov 24, 12 PM". Your week's key puts the date range on its own line under 360px.
  - *Schedule.* "What changed in your schedule" is a 56px row ("What changed" under 360px). Confirm this week carries
    the amber label and the week and shift count, as on Home. At 320 "Tomorrow" joins the first fact.
  - *Time.* Under 360px a day row's range ends its first line with the dash ("8:58 AM –" over "5:28 PM"), a local
    exception to the break-before-the-dash rule. A running total reads "14 h 28 so far" and never splits.
  - *Pay.* "See your hours" sits on the title's row. A replaced statement reads "Earlier version" over "Replaced by
    the Nov 13 correction".
  - *Pick up and swap.* The list leads; "See every posted shift" is its footer link. "Shifts you can't take" with
    "2 shifts, with the reason". Rows that open are teal circles with the swap arrows.
  - *Notifications.* Title, grey line, then the label, as everywhere. A swap or cover request for you is amber with
    "Needs your answer".
  - *Profile and policy.* A setting's state in a card header is one label. Language and policy footer links have 44px
    targets.
  - *Phone tab bar.* 96% white with a 24px blur, so row text does not show through its labels (all roles).
  - *Clocker.* The Employee ID help line is 15px. On a phone the PIN step rests with the language pill whole or out
    of view, never cut.
- **Feature screens and Employee screens (built Nov 17, 2026; see `docs/handoffs/2026-11-17-claude-ui-delivery/README.md`).**
  - *Sheets.* One sheet per feature (`b-restrictions.css`, `b-payroll-import.css`, `b-reminders.css`,
    `b-review-details.css`) and two for the Employee and Lead app (`employee-b-work.css`, `employee-b-account.css`),
    loaded after the area sheets. Rondo business keeps its own `owner-advisor/business/business.css`.
  - *Step flows.* A flow of several steps shows a step line under the title ("Step 2 of 5 · Match people"), one
    decision per step, Back that never loses work, and one filled button (the step's next action). Focus moves to the
    step heading on each step and to the reason when a blocked Next is pressed.
  - *Uncertain results.* "Not confirmed" is amber, never red and never done. It says the result is not known and
    offers one check that looks up the original request; nothing is sent twice. A queue receipt reads "queued", never
    "sent" or "delivered". Complete is said only when the server confirms every part.
  - *Totals.* When a count is not complete it reads "At least N" and "You're all set" is withheld.
  - *Rows that need a decision* (an unmatched row, an undecided break, a batch that needs a check) keep the white
    card and take an amber edge; chips inside share one size and one left edge.
  - *Employee rows.* A row that opens leads with the teal-50 circle and a teal bold glyph; grey is for facts that do
    not open. A note that qualifies a card is that card's footer (13.5/18 grey, 12px above, 16px below).
  - *Copy.* New screens keep every string in one module with `en` and `es`. Bilingual surfaces render both; the
    signed-in app renders English until a stored language is decided.
- **Signed-out pages (Phase 5, built Nov 17, 2026; see `docs/product/review-2026-11-14/fixes/phase-5/README.md`).**
  - *Front door.* The bare domain goes to sign-in. The panel carries the wordmark, the headline and three proof rows
    at its foot; no eyebrow.
  - *Sign-in illustration (Jose, Dec 1, 2026).* On a desktop (1024px and up) the sign-in panel shows Welcome's
    illustration (`/assets/illustrations/mobile-access-welcome.png`) under the headline, in a 22px card on the band's
    glass (`--b-glass` fill, `--b-glass-edge` hairline, `--b-elev-2`), on the same left edge as the headline and the proof
    rows; 480px wide, 560px from 1600px. The headline and card are one group (24px inside, 40px around) that shrinks the
    card on short screens. It replaces the support sentence: people signing in already know the product, and Welcome explains
    it (density rule 5). It is decorative (`alt=""`) and loads eagerly on desktop. Below 1024px (phones, tablets in
    portrait) the layout is unchanged; 1024px-wide tablets in landscape get the panel, as before. Other signed-out pages
    keep the headline and support sentence; Welcome keeps the illustration alone.
  - *One card rule.* On all six pages the card holds the form and its one filled button. Alternatives are text links
    24px under the card (`nav.q-auth__links`), never a second button inside it.
  - *Phone band.* Row 1: wordmark and language pill. Row 2: the back link. Hit areas 48px.
  - *Rhythm (desktop).* Title to subtitle 8, subtitle to first label 24, label to field 8, field to next label 20,
    last field to button 24.
  - *Words.* "Reset" is the one word for getting back in. Titles are imperatives ("Reset your password", "Choose a
    new password", "Set up your account"); Sign in keeps its greeting.
  - *Password pair.* Empty placeholders; each rule under its own field; a mismatch shows after leaving the field and
    is announced once.
  - *Finish.* A 56px teal-50 circle with a 28px bold check, a short title, one line, one filled button.
  - *Policy pages.* The language pill on the band. Legal text is not translated without counsel: in Spanish the page
    chrome is Spanish and one note says the document is in English. The footer no longer says "(en inglés)".
- **Clocker (Phase 6, built Nov 17, 2026; see `docs/product/review-2026-11-14/fixes/phase-6/README.md`).** The band,
  the clock, the glow, the card and the keys are unchanged.
  - *Words for an unknown result.* A punch the kiosk cannot confirm is "not confirmed yet", with the action and the
    time it was pressed ("Your clock in at 9:02 AM is not confirmed yet."). Never "failed", never "saved", never "not
    saved". Buttons: "Check if it saved", "Send it again", "See current status", "Ask Owner to check" (quiet).
  - *Refusals.* Staff screens choose their sentence by the server's code (`clockerPinErrorKey`,
    `clockerPunchErrorKey` in `clocker-copy.ts`); the server's English sentence is never drawn. A new code needs a
    sentence in both languages or a test fails. The way out on the kiosk is a manager.
  - *Offline.* One card on the ID and PIN steps says nothing can be recorded and returns by itself; the clock screen
    carries a note. The kiosk checks again when the connection returns and every 20 seconds while it shows "No
    connection". It never sends a punch by itself. No queued punches.
  - *Receipt.* What and when, the first name on every line, then up to two facts the reply holds (clock-in time and
    time since; break start and length; break type and suggested length). No pay and no weekly total.
  - *Other people's saved punches.* A count only: "1 more saved on this tablet." Never a name or a reference.
  - *Language.* The tablet's choice is kept in its browser (`nevora.clocker.locale`); a tablet with no choice starts
    in the browser's language. The paused, error and not-found pages follow it.
  - *Not found.* The 560px card, one VELANI line, who can fix the link, "Try again", no sign-in link.
  - *Targets and sizes.* Every kiosk control is 56px or more. The short-landscape layout starts at 767px tall; the
    PIN step fits 800x600.
  - *High Contrast.* Under forced colours every control has a border, PIN dots are system-coloured and focus is a
    3px system outline.
  - *Keypad.* A labelled group; a live line says "2 of 4 digits entered", never the digits.
  - *Setup code.* The Owner's page shows it as a QR code of the kiosk link with the code in the fragment
    (`/clocker/<key>#setup=<code>`), never a query string. The tablet reads it once, removes it from the address
    bar, keeps it in memory only, and connects only after a tap. On the Owner's page it leaves when the card closes
    or the code expires.
  - *Kiosk setup screen.* What the tablet will be, three numbered steps, the field, one filled "Connect tablet". A
    refusal sits under the field. Sheet: `clocker-tablet-setup.module.css` (`clocker-setup.module.css` is a retired
    name a governance test forbids).
  - *Owner's Clocker pages* sit in the Settings frame (title 130, band 224, or 296 with search and tabs, one 812
    column); rules in `src/components/clocker-owner-b.css`, strings in `clocker-owner-copy.ts`. A tablet row: 36px
    lead, name, an amber chip only for "Not set up", "Code expired" or "Location inactive", then where, state and
    when in grey; one tinted and one quiet action. After a PIN save the form is gone: "PIN set for Maria Rivera. Tell
    them in person."
  - Supersedes the kiosk labels in the Clocker bullet below where they differ ("Check action status", "Retry same
    action"), and 48px kiosk targets.
- **Motion, success and loading (Phase 7, built Nov 17, 2026; see
  `docs/product/review-2026-11-14/fixes/phase-7/README.md`).** Transform and opacity only, the `--b-dur-*` tokens,
  everything behind `prefers-reduced-motion: no-preference`. Sheets: `b-motion.css`, `b-moments.css`,
  `b-shimmer.css`, loaded last. The Clocker keeps its own motion.
  - *Sheets and dialogs.* On phones a sheet rises from the bottom edge while its scrim fades. From 768px a dialog
    fades and rises 8px; a panel on the right edge fades and comes 12px from that edge. Enter 300ms, exit 150ms. A
    phone sheet is fixed to the window, whatever the scroll position behind it.
  - *Menus and popovers.* Opacity, 4px and a 0.98 scale from the corner nearest the trigger. Enter and exit 150ms.
  - *Toasts and the offline pill.* Opacity and 8px (toast) or 4px (pill). Enter 300ms, exit 150ms. A replaced toast
    leaves at once.
  - *An exit never waits.* In Chromium a closing sheet is already closed: focus is back on its opener and the page
    takes a tap while the sheet leaves. WebKit and Firefox hold the sheet for the 150ms. The timing helper is
    `src/components/kit/overlay-exit.ts`. A dragged sheet leaves from where it was let go.
  - *Press.* Rows, tappable cards, tabs and text links tint at once (4% ink on white; 8% of the control's own text
    colour on the band and on tabs). Compact controls scale to 0.96. Nothing full-width scales. Enter and Space show
    the same (`src/components/kit/press-feedback.tsx`). Under reduced motion a button tints in place of the scale.
  - *Reduced motion.* Nothing travels or scales. An overlay (sheet, dialog, menu, toast, offline pill) fades in over
    150ms, opacity only, and leaves at once; a dragged sheet still follows the finger. This keeps the fades of NV-251
    and NV-329 (decided Nov 17, 2026). Every stylesheet that moves anything has a reduced-motion rule;
    `src/app/app/b-reduced-motion.test.ts` fails when one does not, and fails if anything moves under reduce.
  - *Success.* One pattern, the kit's done state (`BState kind="done"`): a green-50 circle with a bold green check
    (48px inline, 56px with a 28px check for a page finish, 36px in a row) that settles once in 300ms and is still
    when the state was already true on load. An inline result replaces the form or row it came from: a title that
    names what is now true, one line with the next fact, at most one tinted next step and a quiet second way on. A
    page finish is centred with one filled button. Strings in `src/components/owner-b/moments-copy.ts`. Done is green
    everywhere: the app's mark, the Clocker receipt and the signed-out finish (`.q-auth__mark--done`, decided Nov 17,
    2026). A signed-out mark that is information (the "check your email" envelope) stays teal.
  - *Truth.* The mark shows only after the server confirmed. "Sent" is not "approved", "queued" is not "delivered",
    "saved" is not "paid". A queue receipt, a closed request and an unknown result never carry it.
  - *Said once.* `role="status"`, or focus on the result's title when the screen changed under the person, not both.
    A focused title draws no ring. A result drawn inline sends no toast.
  - *Payroll and money* use the same mark and layout and nothing more. A celebrated moment is the same mark with
    one ring; the gate in `src/lib/celebrations.ts` is unchanged. Supersedes the twelve-particle "Moment".
    Publishing pay statements only queues them, so its result says "Saved" and no toast says they were shared.
  - *No timer moves the person.* After approving a timecard the next one opens only on "Next timecard" (OW-037,
    decided Nov 17, 2026: no automatic advance).
  - *Shimmer.* One light band crosses every placeholder block on one clock, 1.6s a pass, starting after 300ms of
    loading, transform only. Static under reduced motion. The shared placeholder carries it; a page never asks.
  - *Hand-over.* When a page replaces its placeholder nothing moves; only card contents fade in over 150ms on kit
    screens. A placeholder that no longer matches its page is a bug.
  - *Spinner.* One ring in the text colour (20px in a state card, 16px beside words), one keyframe (`b-spin`). Never
    alone: words sit beside it. `BButton busy` keeps the button's width and sets `aria-busy`.
  - *Tokens.* `--b-scrim`, `--b-press-tint`, `--b-press-tint-own`, `--b-dur-shimmer` (1600ms), `--b-delay-shimmer`
    (300ms) and `--b-dur-spin` (800ms) live in `src/app/b-tokens.css`. The travel distances (8px rise, 12px side,
    4px and 0.98 for menus, the shimmer's span) stay private to `b-motion.css` and `b-shimmer.css`.
  - Supersedes the 360ms and 240ms sheet timings and the 420px desktop slide (R8), and Phase 2's "loading is
    static".
- **States and menus.** The state card's empty kind is grey with a tray glyph; the warning glyph is for failures.
  Menu items have 10px corners inside the 16px menu (supersedes 8px near 1891).
- **Motion.** The press scale runs only under `prefers-reduced-motion: no-preference`.
- **Forms.** Inline validation re-asserts `aria-describedby` each time and announces with `role="alert"` on blur and
  input (supersedes the note near 769).
- **Phone bottom bar.** Pages outside the five tabs (More, Insights, Settings, Profile, Notifications, Help, Updates,
  My pay) light no tab. This reverses the Nov 7 rule "More and the pages it opens light Home". Jose to confirm.
- **Clocker.** Sign-in is Employee ID, then PIN (Jose's Nov 11 decision). The lockout card names who is paused ("Your
  PIN is paused" or "This tablet is paused") and shows the clock time ("Try again at 10:58 PM."); a person-level pause
  card clears after 30 seconds. Buttons are sentence case ("Clock in", "Clock out", "Try again"); "Refresh clock state"
  is "Refresh"; "Help with a saved action" is "Something didn't save?"; "Action reference" is "Reference". The kiosk
  has its own error screen in the tablet's language with no sign-in link, and the paused page follows the tablet's
  language. Supersedes the exempt-word list near 751, 955 and 1637 to 1639, "No lockout countdown" near 1650, and the
  labels near 1654 to 1667. `.21st/DESIGN.md:68` carries the same old list.
- **Billing pages.** `/app/billing`, `/pages/plans`, `/pages/nevora-billing`, `/pages/nevora-billing-return`,
  `/pages/es-*` and the paused Clocker page use the sign-in frame: wordmark, Inter, teal band or panel, white 22px
  card, pills. The Signature look is retired there too.
- **Attendance words (Jose, Nov 11).** "Not clocked in" for a shift that started with no punch, "Clocked in late" for
  a late arrival, "Missed" for a shift that ended with no punch.
- **Payroll scope wording.** Owner screens carry "Calculate pay and share statements. You pay your team outside
  NEVORA.", a "What's next" card after approval, and "Scheduled payday" in place of "Payday" or "Next payday" wherever
  NEVORA shows a date from the pay schedule. The pay statement PDF text near line 1347 ("You take home") is unchanged
  and waits for Jose's and counsel's wording; see PY-2 in the inspection.
- **Premium pass (built Nov 18, 2026; see `docs/product/premium-pass-2026-11-18/README.md` and its `spec.md`).** Jose
  asked for every warning, status label and icon to be more premium, changing only what is clearly an upscale. The kit
  (`src/components/owner-b/b-kit.tsx`, `owner-b.css`, `src/app/b-tokens.css`, `src/app/app/b-foundation.css`) carries
  each building block once; a page uses it and nothing parallel to it.
  - *Status labels.* In a list the normal state is quiet grey text (`BStatusText`, with a 6px green dot for someone on
    the clock): "Clocked in", "On break", "Off today". Only an exception is a chip (`BChip`): 22px, 12/16 at 600, a 1px
    edge in its tone's ink. "Clocked in late · 9 min", "Not clocked in · 35 min", "Missed". "Working" is retired. Time
    facts ("Tomorrow", "Starts in 2 h", "In 9 days") are grey meta beside the title. One count (`BCount`): a 20px pill
    that never breaks. On phones a status drops under the name and its sub-line.
  - *Facts lines.* Facts joined by a middle dot use `BSegs`: each fact stays whole and no line starts or ends on the dot.
  - *Notes.* Every tinted note is `BCallout`: a 600 title line, the body in ink2, an 18px glyph on the title's line, a
    1px edge that survives High Contrast, at most one teal link. An email wraps only after "@" (`BEmail`). The Spanish
    Privacy note at 390 is the reference.
  - *One glyph per meaning.* WarningCircle (red, stops you), Warning (amber, check), HourglassMedium (wait), Info (teal),
    ShieldCheck (privacy), Question (not confirmed, on the Clocker too), Check (done), LockSimple (locked). Time off is
    CalendarMinus, Can't work UserMinus, timecards Clock, My pay Receipt, Help Question, the bell one Bell. Sizes: 12
    chip, 16 inline, 18 lead, 20 control, 22 in a 48px state circle, 24 tab, 28 finish. The nine duotone icons stay.
  - *Field errors.* One line on every signed-in form: a 16px WarningCircle in its own column, the words in red at 500,
    a second line starting under the words, glyph and gap in em so they grow with the text (`form-validation.tsx`, and
    `FieldErrorLine` for a form that draws its own message). A message that would appear while a pointer is pressed
    waits until the press ends, so it never pushes the button away from the pointer. Signed-out forms keep
    `auth-validation.tsx` with the same look.
  - *Button heights* (`--b-btn-h*`). 36 in card headers; 44 for row actions, state cards and form and sheet footers,
    drawn 44 on every width; 40 on phone bands and 48 on the band from 768; 52 for a full-width primary and the one red
    destructive confirm. Square buttons became pills; one disabled look. Still 42 and listed for Jose: the band's
    q-nav pills and the shift cancel in `owner-b-desktop.css`.
  - *Closed pages.* Every closed page has one tinted step. Without a page that does the job for this person, the step
    is "Return to Home".
  - *Glass.* The band's glass tiles are 8% white inside the signed-in shell, so white words on them read at least
    4.9:1. The Clocker band pills read at least 4.96:1.
  - *Clocker.* One tone per outage (the ring, the band dot and the screen); every state screen has one layout, the icon
    ring above the title on white. "Return to PIN" is "Done" / "Listo", or "Start over" / "Empezar de nuevo" on "Enter
    your PIN again". The lockout keeps its Pause glyph (Nov 10 review) until Jose decides.
  - *30-day phase screens* (employment dates, Christmas bonus hours, Shift matching, the 12-hour flag, the Privacy
    layout): reviewed and fixed to the same standard; their type is in rem so 200% text scales with it. See
    `docs/product/premium-pass-2026-11-18/30-day/README.md` and `final/fixes/ff.md`.
  - Supersedes any older chip, note, glyph, error or button size in this file that differs from the list above. Section
    2 of the spec lists what the pages drew before the pass.

- **Rondo AI (built Nov 18, 2026; see `docs/handoffs/2026-11-18-claude-rondo-ai-ui.md`).** The adviser is "Rondo AI"
  wherever the product names it (sidebar, rail, More, page titles, back links); a reply's author is "Rondo".
  - *Nothing AI-generic (Jose, Nov 18).* No sparkle, magic wand, robot or brain glyph; no gradient, glow or shimmer used
    to say "AI". Rondo's glyph is Phosphor ChatsCircle (two speech bubbles, a conversation), key `rondo`, in the
    sidebar, More and beside a Manager's answer. Rondo's tools have their own glyphs: Weekly plan CalendarDots, Company
    knowledge BookOpenText, Business records CashRegister. Rondo's pages use the corporate kit like every other page.
  - *Owner.* Listed under More in the sidebar and on More when the adviser's switch is on; no card on Home (Jose
    decides). The Owner's Rondo AI page: teal band; tools as rows; issue rows with a facts line (place · day · time) and
    one tinted action; kit stats for the briefing; the two checks as form cards; the conversation card with the note
    "Answers to typed questions are off" while no AI service is approved; priorities, goals and tasks in one card. From
    1280 a 1080 frame with a 340 right rail. Dates read "Wed, Nov 18", times "9:27 PM", zones "Puerto Rico time".
  - *Manager.* Same address, its own read-only view: location (a select, or a plain line with the map pin for one),
    the Weekly plan's week stepper with "This week" as a facts line, "Ask Rondo" (four guided questions as rows; the
    asked one teal; the reply above them: the question in grey, the glyph in a teal circle, the figure at 24/30 700,
    what it counts, then location · week · "Checked 9:28 PM"), and "Week by day" (seven rows: day, a facts line of
    published, drafts and released with zero facts left out, planned hours on the right). Quiet notes under the cards.
  - *Words that carry meaning.* Hours are "Planned time from the schedule. Timecards show hours worked." Released shifts
    "followed an approved 'Can't work' request" and "aren't in the draft or published counts". A failed read never
    shows as zero. Copy follows stop-slop: plain, specific, active, no filler or hype.
  - *Private and short-lived.* A Rondo read stays on screen only for the lease the server gives it, renews while the
    page is in front, and hides when the person switches away ("Details hidden", "Show again").
  - *Kit.* A kit button (`b-btn`) never shows the browser's outset border on a corporate-kit page.
- **Audit fixes (Nov 19, 2026; see `docs/product/review-2026-11-19-audit/README.md`).** From the desktop and mobile defect
  audit of `bc75950a8`.
  - *Clocker on short screens.* A landscape screen under 32 lines of text tall (512px at the default size, 600px wide and
    up: a phone held sideways) keeps the side band, narrower (240 to 340px) and tighter, so the location, date, state,
    time zone and tablet name stay in view; a name too long even for that scrolls inside the band and is never clipped.
    Its PIN step puts the keypad beside the field, its message and Continue. A short phone (under 48 lines tall) tightens
    the band and the card so the PIN step fits a 568px screen, and opening the PIN step scrolls just far enough to show
    Continue. Keys and buttons keep the 56px floor; the tab order is unchanged.
  - *Facts lines are never cut.* A row's facts line built from parts (place · state · last used) wraps between its parts
    at every width; the two-line clamp under 360px does not apply to it.
  - *Whole names in the schedule grid.* A person's name wraps in full in the Owner and Manager grids at every width, and a
    long name makes its row taller. No ellipsis and no name that only a mouse tooltip shows.
  - *A decision whose answer is lost.* Decline and Approve for time off (the request page, the Waiting list, Things to
    do) never fall through to "Nothing was changed". The buttons step aside for an amber note: "Your decision isn’t
    confirmed yet" / "The answer didn’t arrive, so it may already be saved. Check the request before you decide again."
    with one check. The request's page then reads "Already approved" or "Already declined" with who and when, or the
    buttons return under "This request is still waiting. Decide again."

- **Owner and Manager controls (Nov 19, 2026; SCRUM-215, 218, 214; see
  `docs/handoffs/2026-11-19-claude-owner-manager-controls.md`).** On Development's contracts, English and Spanish.
  - *Language.* These screens speak the person's portal language (`readPortalLanguage`: saved choice, then the device's
    `nv-lang`, then the browser). Where the rest of a page is still English, the new card or page carries its own `lang`
    (`CorpPage`/`CorpCard` take `lang`). Money is exact ("$18.255" is never rounded), dates are `en-US` or `es-PR`.
  - *Action grants.* On a Manager's Access page, under Management access: "What they can approve", one group per location
    the Manager manages, three switches each (Publish schedules, Approve time off, Review time exceptions). A switch shows
    the server's state only and moves when the save is confirmed; a lost answer says "Not confirmed" with "Check again"
    (the same command, sent again), a conflict asks for a reload. The Manager's Profile lists what they can approve and
    where, and who to ask for the rest. A refusal names the missing grant and who decides (publishing, time off).
  - *Week starts on.* Scheduling rules has the planning calendar (Owner edits, Manager reads). When it isn't Monday, the
    schedule shows the planning week as two parts, each with its schedule week's own label and a way to open it;
    publishing and history keep their Monday weeks.
  - *First-week setup.* Owner Home's setup slot is the five server-confirmed steps with a five-part track: a done step is
    a green check and "Complete", the next one a teal ring and a teal "Next step" chip, later ones "To do"; each row
    carries its one-line reason under the title (Wave 3, Dec 2, 2026). It reads again when the
    Owner comes back to the tab. A failed read is "unavailable right now" with Try again, never "nothing to do"; a
    finished setup leaves Home. The older coverage and hour-target items stay in Things to do.
  - *Pay rate.* An Owner-only page under each person (Team › person › Pay rate): rates now by location ("No rate" is
    amber and never shown as $0; "$0.00/h, Saved as zero" is a recorded zero), the next scheduled change, history with
    who, when and why. Change: set or remove a rate at chosen locations from a day, then a review with each location's
    old and new rate, then one save. It shares the scheduling restrictions page's parts. An unconfirmed save is held and
    only ever sent again unchanged.
  - *Base scheduled pay.* The Owner's schedule has one estimate card: the total in the header, a row per location with
    shifts and hours, "Incomplete" with what is priced so far ("$1,240.00 for 30 of 36 shifts"), "No pay rates" with a
    way to Team. "What's included" opens the basis. It is an estimate, never payroll.

- **Time off for Owners (Nov 20, 2026; see `docs/handoffs/2026-11-20-claude-pto-owner-screens.md`).** On Codex's PTO
  contract, English and Spanish, in the same parts as the pay rate page (`.rs` fields, footer, issue and done cards).
  - *Policies* (Settings › Time off policies): Vacation, then Sick, then others by name. A row says the daily hours, the
    earning rate and the carryover in one line, with an On/Off chip. The code is fixed after creation.
  - *Balance* (Team › person › Time off balance, Owner only): balances by policy, then history newest first. Each entry
    is "kind · policy" with its signed hours on the right and a line that explains it (from finalized timecards for a
    period, approved or cancelled time off, or who made it); an Owner's reason shows under it. An adjustment reviews
    now / change / after; one that would go below zero stops before sending.
  - *Cancel approval* (Team time off › Approved): a quiet text action under the row opens an in-place confirmation;
    the red-edged "Cancel time off" is the commit. The list then says the paid time went back to the balance.

- **Final polish, Owner (Nov 20, 2026).** Jose asked for a last pass on the Owner's screens before production and a
  Home that reads as a dashboard.
  - *Today.* Home's "On now" card is "Today": three figures (people scheduled today, their scheduled hours, the most
    people on at once and its hour), then one bar per hour of today's published schedule, its height the people working
    in that hour. Past hours are grey, the current hour is teal and labelled "Now", later hours teal-tint. Everything is
    counted from Today's shifts; a day with no shifts draws no chart. The people on now have their rows in the card at
    every width, phones included (it was hidden there, then one row of faces; rows since Nov 28). Wherever the card is
    narrow (phones and the Owner's desktop column, below 30rem), a row's status sits on its own line under the name and
    shift time, as on Team (Dec 2, 2026). "See everyone" opens the list of everyone. The
    bars rise once when the read arrives (300ms, 14ms apart) and are still under reduced motion.
  - *Shortcuts.* Four links: Add shift, Add employee, Send update, Time off (the last two only while their module is
    on). On desktop they are 36px glass pills on the band, in the rail's column beside the live figures, which now
    span the main column. On phones and tablets they are white 56px tiles under Things to do (two across; four across
    from 768px), each with the 36px teal-50 circle. Only one of the two is displayed at a width.
  - Supersedes "On now is a desktop and tablet card" (MG-011) and the 640px live strip on desktop Home.
  - *One phone frame.* Back-link pages (the q-nav and c-nav layer) match the main screens: 14px card gutter, title at
    20, the back circle at 14,6, one band gradient, the first card 20px under the hero's last line with 40px of teal
    under it, tabs 16px under a title, row dividers edge to edge, cards 12px apart, and the page ends 40px above the tab
    bar. Supersedes the 16px gutter, the 44px run-under and the inset dividers in the Nov 5 phone notes.
  - *Desktop bands.* Updates, Notifications, Requests and Exchange end at 296 with their tabs at one height. More,
    Help, Profile and Notifications share Profile's frame from 768px: no back link, title at 88, the 812 column. Sign
    out is the More card's last row. The Schedule's first card starts at 244. Create actions on the band lead with a
    bold Plus. Timecards' in-card tabs are the segmented control.
  - *Rows.* On phones a person's state sits under the name and its sub-line on every Team row. A ringed avatar keeps
    the 36px lead (the ring is drawn inside). Two names in a swap are joined by a bold ArrowsLeftRight, said as "and"
    (`BSwapNames`). An open shift row's title is its time range; day, place and need are its facts line. Decline and
    Approve sit right-aligned, 8px apart, 112px each on phones.
  - *Forms.* Posted open shifts is a kit page (card, 560 field block, one filled button) and lights Schedule. Save
    and Cancel sit in the card footer from 768px on every form; Save appears after a change. New update shows its step
    line. Date and time fields draw the bold calendar and clock in field-edge grey with a grey empty format.
  - *Open for Jose:* one date-range form ("Nov 16 – 22" or "Nov 16–22"; both are in use), the kit's own quiet
    button (still the grey fill, about 75 uses, Employee pages included), and the new Insights line "Late clock-ins
    aren't counted for this period."
  - *Three button kinds (round 2).* On Owner and Manager pages a secondary action (Download, Upload, Request time
    correction, Prepare, Choose dates, Try again) is the tinted pill, whatever older class draws it (`c-btn--secondary`,
    `q-btn--sec`, `q-bs`, `wc-btn--sec`). Cancel, Decline, Back and Keep are quiet text buttons (`b-rowact--quiet`). The
    grey fill belongs to the disabled pair only. Employee and Lead pages keep the grey secondary until their own pass.
  - *Timecard sheet.* "Needs attention" is the kit's amber note with its one action. The decision footer stays at the
    foot of the sheet on phones and of the panel from 768px. After a save the result is a white card with the kit's
    done mark. In the list and the sheet only an exception is a chip ("Correction waiting", "Missing clock-out");
    "Ready to approve" and "Ready to finalize" are quiet text.

- **Owner premium round (Nov 21, 2026; see `docs/handoffs/2026-11-21-claude-owner-premium-round.md`).** Jose's words:
  light tinted buttons, labels and message strips are "slop"; a message is never "just a box with some message inside";
  the check mark must look premium, with motion; "make things premium and organized". His picks came from boards
  (`docs/product/review-2026-11-21-owner-premium/`). The shared kit parts (white button, no-box note, dot-and-words
  status, plain counts, duotone in icon circles, 10px button corners) are recorded under the Employee, Lead and Clocker
  polish bullets; the rules below are the Owner side and the parts this round added.
  - *No tint behind words.* On Owner and Manager pages a teal-50, green-50, amber-50, red-50 or pale grey fill is
    allowed only in icon circles, avatars, the selected thumb, bars and tracks, the current navigation item, a selected
    row and the band's glass. The Nov 21 scan (computed colours on 72 Owner routes and the decision flows, 1440 and 390)
    found none left.
  - *Buttons.* 10px corners (8px at 36px) through `--b-radius-btn` and `--b-radius-btn-sm`; heights stay 36, 44, 48
    (40 on a phone band) and 52. Chips, segmented controls, avatars, icon circles, the search field and Home's shortcut
    tiles keep their shapes. Supersedes "every button is a pill".
  - *The success mark.* One mark for every confirmed result (`BDoneMark`): a solid green disc (`--b-green-solid`), a
    white tick it draws once by its stroke, a 4px halo and a soft green glow; 36px in a row, 48px in a result, 56px on
    a page finish; still when the state was already true on load. Signed-out finishes copy it (`auth-b.css`). The
    disc settles in 420ms, the tick follows 120ms later over 320ms, one ring leaves once; nothing under reduced motion.
    Supersedes the green-50 circle with a green check.
  - *One result.* A decision's result replaces the buttons or the form it came from, inside the same card: the mark,
    a title that names what is now true ("Swap approved", "Isabel is deactivated", "7 timecards approved", "Export
    ready"), one line with the next fact, one next step. A declined or closed request is a grey result with its own
    glyph, never the mark. An inline result sends no toast (Team time off).
  - *One confirm.* A question that is already asked is a block (`DecisionAsk`): a 600 question, one consequence
    line, the safe way out as quiet text on the left, the commit on the right (red-edged when destructive). Used for
    Decline time off, Cancel time off, Delete this shift, Deactivate, Remove tablet (a centred dialog from 768px, a
    bottom sheet on phones) and "Approve N timecards?".
  - *Uncertain.* A lost answer is one amber note with one check ("Check again", "Check and continue"); a commit
    button keeps its label with the busy ring while it saves. On a request's own page the note is a white card.
  - *Facts.* The details under an opened request are label and value rows between two hairlines, no box. A person's
    own note is a quote in ink2, no fill.
  - *Schedule.* A shift is a white capsule: 10px corners, one hairline and a soft shadow, the time in ink at 600, the
    position in grey, a 3px foot. State is the foot and the edge, never a fill: published teal, draft grey, open a
    dashed amber edge and amber foot, "Needs cover" an amber ring. With one day open (wherever the grid shows) the
    column is a timeline: a day axis from the earliest start to the latest end on whole hours, at least 8 hours wide,
    faint gridlines, each capsule at its hours (`src/lib/scheduling/day-axis.ts`). Phones keep the day list. One way
    back from the day view: the "Full week" button. Supersedes "published blocks teal-50".
  - *Timecards.* "Finalize timecard" acts on one timecard and says so. After Approve the footer is "Next timecard";
    Finalize is in the footer only when every card is approved. "Earlier versions (n)". Select mode says "7 ready · 5
    can't be approved yet". A correction request's sent state has no mark (it is not approved yet).
  - *Figures.* Staffing and other figures are ink; a bar, a dot or the word beside them carries the tone.
  - *Home shortcuts and finder.* The finder leads each row with its destination's own glyph; no results reads
    `Nothing matches “query”`.
  - *Asking first (Jose, Nov 21, 2026: "Yes, all three").* Finalize on a timecard asks ("Finalize Ana's timecard?" /
    "It locks this timecard for payroll. Reopening it needs a reason.", quiet "Not yet", the filled commit). Every
    Decline asks, and so does Close request: time off (rows and the request's page), swaps, cover, call-outs,
    corrections and a Rondo plan, each with its own question and one consequence line from facts the screen holds.
    Nothing is sent when a question shows or on the safe way out; one question is open at a time; focus goes to the
    question and back to its opener; Escape keeps. A question in a row has no panel: one hairline above it.
  - *Discard changes.* Leaving an Owner or Manager form with unsaved edits asks "Discard changes?" / "Your edits on
    this page haven't been saved.": quiet "Keep editing", red-edged "Discard changes"; a centred 460px dialog from
    768px, a bottom sheet on phones (`kit/use-discard-guard.ts`, `kit/discard-dialog.tsx`). It covers in-app links,
    the form's own Cancel and back link, the finder and browser Back (where the browser's Navigation API exists);
    closing the tab gets the browser's own prompt. A clean or just-saved form never asks; a multi-step flow asks only
    when leaving the flow. Forms that save each control at once (Features) need none.
  - *Discard changes on Employee and Lead forms (Nov 21, 2026).* The same question, same look, on: Availability (the
    Employee page and both older editors), a Lead's "Message today's team", and an Employee's work-restrictions request
    (leaving, and its own Cancel). Availability keeps a draft per week, so moving between the usual week and a single
    week never asks; an untouched request and a save in flight never ask.
  - *Date ranges (Jose, Nov 21, 2026).* A range of dates is written closed: "Nov 16–22" (en dash, no spaces, the
    month once); across months "Nov 30–Dec 6"; across years "Dec 28, 2026–Jan 3, 2027". One helper writes it,
    `dateRange` in `src/lib/duration-format.ts` (Spanish keeps day-first: "16–22 nov"), and every shared formatter
    calls it. A time range keeps its spaced dash ("9:00 AM – 5:00 PM") and its short phone form. A range whose ends
    carry weekday names ("Fri, Dec 4 – Sun, Dec 6") stays spaced until Jose decides; the PDFs are unchanged.
    Employee screens use the same form (Jose, Nov 21, 2026): the week on Home, Schedule and Time, pay periods, time
    off ranges, notification dates and the timecard header all call `dateRange`; none writes its own dash.

## Previous direction (October 20, 2026; superseded)

| Surface | Design then | Source |
|---|---|---|
| Employee app (Employee and Lead, `data-nv-e5`) | Signature, approved October 20, 2026 | [SIGNATURE-SPEC.md](docs/product/specs/employee-style/signature/SIGNATURE-SPEC.md) |
| Sign-in, forgot access, reset access, account activation (`.ap`) | Signature (E4 sign-in carried forward) | SIGNATURE-SPEC.md; [auth-premium/SPEC.md](docs/product/specs/auth-premium/SPEC.md) |
| Clocker tablet and PIN setup | Signature (approved c4 boards) | SIGNATURE-SPEC.md |
| Manager and Owner (`data-nv-clean`) | Clean manager v3 (approved October 19) | [clean-manager/spec.md](docs/product/specs/clean-manager/spec.md) |

Signature in one paragraph (history): a deep band (`#0D3634`) with the NEVORA Λ mark and grain carries each page's key fact in
large light type; a soft-white sheet (`#F7F6F3`) rises over it with 28px top corners and holds white cards (22px
radius). One message per card, no glass, Phosphor regular icons (fill only for the active tab), no illustration on Home.
Shared values are in `src/components/signature/tokens.css` (`--sig-*`). Pages read those tokens and never declare their
own palette.

**What this supersedes, for the Signature surfaces only:**

- "Typeface 75" and "Applying this reference to NEVORA" (orange, Inter, JetBrains Mono labels).
- "Employee login", "Forgot access", "New user account activation", "Authentication family refinement" and "Set a New
  Password refinement": their **visual** rules (blue and cyan, illustrations, motion, 18px frame, 52px/17px controls).
  Their **workflow, privacy and copy** rules still hold, including the Registered Email Invitation Rule, the Truthful
  Feedback Rule and the exact "Brighter work ahead" wording from `src/lib/brand.ts` if the slogan is shown (the
  Signature sign-in does not show it today).
- The employee parts of the Gusto sections (Batch 2 portal palette, U2 Today Home, U6 pay, D5 employee desktop) and the
  "Employee My Time and Timecards" refinement.
- U9's Clocker teal tokens (`#077572` family): the Clocker now uses the Signature deep palette.

**Front-matter values corrected or marked on October 20, 2026:**

- Added `sig-*` colours, type roles, radii and components (current).
- The Gusto teal `#077572` family is marked as the base layer and B1 default, not the rendered palette of either role
  shell. Manager/Owner render `#087571` (`--cm-tint`).
- `login-blue #0756D9` and the other `login-*` colours, components and type roles are marked historical.
- `label-md` and `login-workspace` (JetBrains Mono) are historical; JetBrains Mono survives only for code and hex inputs
  on a few Owner and payroll-export screens.
- `rounded.card 18px` and `rounded.control 17px` are historical. The Gusto base uses 12px cards and 8px controls.

**Open decisions for Jose** (details in SIGNATURE-SPEC.md section 17): teal or green for "done"; a 300 display-weight
floor; system font or Inter everywhere (PIN setup also bundles Inter a second time); how company branding (B1) appears
in Signature; ink or teal links; button radius 16 or 14; band headline weight 300 or 400; press scale and duration;
moving `/reset-access` off the old ivory sign-in colours; 11px caps; adding the untracked phase-3, phase-4, activation
and Clocker boards to the repository.

---

# Typeface 75 - Premium Mechanical Keyboard

> **Superseded (October 20, 2026).** This orange/Inter reference no longer describes any current surface. See "Current
> direction" above. Kept as history.

Source: Neuform Featured templates from top creators. Author: Meng To (@mengto). Views: 52; favorites: 17; remixes: 0. Tags: dashboard, charts, bento, animated, webgl, threejs, navigation, links.

## Overview

Typeface Premium UI Showcase Section is designed for demonstrating an application interface and hierarchy. Key features include dashboard-like visual hierarchy and dense but readable content organization. Built with custom CSS, it is suitable for product showcases and interface-first landing experiences.

Typeface 75 Overview Design Tech Specs Pre-order Award-winning layout Engineered for tactile precision. A completely re-imagined seventy-five percent layout. Featured In The Verge Wired TechCrunch

## Composition

Use the attached HTML reference as the source of truth. Preserve the visible hierarchy, first-screen composition, section rhythm, density, and interaction tone before adapting copy or content. Follow the rendered preview for headline scale, supporting copy, navigation density, and component placement.

## Colors

Anchor the palette in primary #ED724C, secondary #FAFAFA, accent #D8613C, background #FAFAFA, surface #E5E7EB, text-primary #111827. Keep background, surface, text, and border roles distinct so generated layouts retain the same contrast pattern as the source.

## Typography

Use Inter for display moments and Inter for body copy unless the HTML clearly demands a compatible fallback. Labels and technical metadata should use JetBrains Mono or an equivalent mono face.

## Layout

Keep spacing deliberate and stable. Favor the same grid direction, max-width behavior, card density, and responsive stacking seen in the HTML. Do not replace distinctive source structures with generic SaaS sections.

## Components

Dashboard, chart, and data panels should preserve their compact operational hierarchy, nested surfaces, and metric emphasis.

## Motion

Preserve existing motion cues such as masked reveals, staggered entrance, hover lift, scroll-triggered transitions, and ambient movement. Keep easing smooth and restrained.

## WebGL & Effects

If the source includes canvas, WebGL, Three.js, gradients, particles, or atmospheric effects, rebuild them as supporting layers behind the content. Keep effects performant, responsive, and secondary to the interface.

## Guardrails

- Do not flatten the source into a generic card grid.
- Do not swap the color mode unless the source clearly supports it.
- Preserve the first viewport signal, focal object, and visual density.
- Keep buttons, cards, and badges aligned to the same radius and border language.

## Applying this reference to NEVORA

NEVORA's existing screens remain the structure and motion baseline. Jose subsequently authorized modest layout refinements to the employee home for mobile and desktop usability. Keep Today and recorded clock status first, followed by upcoming shifts and weekly totals. Preserve navigation, data contracts, workflow behavior, existing transitions, and reduced-motion behavior. The supplied 64px display and 80px section spacing are reference tokens; do not force marketing dimensions or scroll pinning onto compact workforce screens.

Apply the orange palette, Inter family, restrained mono metadata, neutral surfaces, borders, and corner treatment through the existing CSS token system. Keep the current dark navigation rail, official NEVORA logo assets, and success/warning/danger meanings. Use charcoal labels on orange action surfaces and the darker orange derivative #9F3821 for small links. White (#FFFFFF) is the elevated panel surface; #FAFAFA is the canvas, and #E5E7EB supplies quiet inset surfaces and dividers. Shadows stay subtle. Existing circular icon buttons and kiosk keypad geometry remain intact.

The login now uses Inter throughout. Jose authorized modest login layout changes and animations after the initial visual refresh; its wider desktop form and compact mobile composition accommodate the supporting sentence without a separate font fallback.

No separate HTML reference was attached to this request. NEVORA's existing rendered screens are the workflow baseline. Do not add a keyboard hero, new charts, or WebGL solely because the reference mentions those features. The explicitly authorized motion on Employee Login, Forgot access and New user account activation is scoped to each illustration and supporting headline.

Fonts are bundled locally under `public/fonts/typeface/`, with their SIL Open Font Licenses. The implementation stylesheet is `src/app/typeface-theme.css`, imported after the existing global stylesheet.

## Icons

Use [Phosphor Icons](https://phosphoricons.com) as the shared interface icon family. The pinned implementation is `@phosphor-icons/react` 2.1.10. Import individual SSR-compatible icons so the same wrapper works in server and client components without adding a context provider. Use regular weight at 18–22px for navigation and actions; reserve duotone for explanatory artwork. Keep navigation labels visible, inherit `currentColor`, hide decorative SVGs from assistive technology, and label icon-only controls. Keep a minimum 44px hit area and visible keyboard focus.

Choose icons by task: House for Home, CalendarBlank for schedules, Clock for recorded time, UserCheck for availability, CalendarMinus for time off, and ArrowsLeftRight for shift requests. Do not generate raster navigation icons or replace official brand marks. API guidance: [official React package](https://github.com/phosphor-icons/react).

## Illustrations and assets

Project assets live in [public/assets](public/assets/README.md). Use original model-generated flat editorial artwork with restrained geometric forms, orange accents, charcoal detail, neutral surfaces, and transparent backgrounds. Illustrations support the adjacent content and remain secondary to operational information. Keep text, time values, statuses, and controls in real HTML. Decorative images use empty alt text and fixed dimensions; meaningful imagery needs descriptive alt text. Never imply a published schedule, successful punch, or confirmed pay through artwork.

The official NEVORA logo, wordmark, and PWA icons remain unchanged. There were no stock content photographs in the current page inventory. New workday and planner illustrations replace decorative visual treatments where useful, without adding image filler to every screen. Record prompts, source files, dimensions, and usage in the asset manifest. Generate future page artwork with the built-in image model using the same palette and style.

## Employee login

> **Visual rules superseded (October 20, 2026)** by Signature (SIGNATURE-SPEC.md). The workflow, security and copy rules here still hold.

The sign-in task leads. Keep Employee ID, Password, Sign In, Forgot access?, Activate your account, configured workspace identity, and Velani ownership visible and readable. Preserve the native server form, password-manager autocomplete, validated return destination, activation redirect, credential verification, and session creation. Do not add unsupported social login or fabricated testimonials.

NEVORA's slogan is **Brighter work ahead**. Keep this exact wording; it is the Employee Login, Forgot access and New user account activation illustration panels' headline and is defined once in `src/lib/brand.ts`. Do not replace it with newly invented positioning copy.

Jose explicitly selected **NEVORA blue and cyan** for the login on 2026-10-10. This is the shared Employee Login, Forgot access and New user account activation palette variant: primary #0756D9, hover #003AAE, cyan #43CCFB, and ice #F0FBFF. The rest of the portal retains the orange reference system. Keep white labels on cobalt actions, blue links on white, and clear blue keyboard focus. Cyan supports the artwork and focus on the blue panel; it is not a small-text color on white.

Use one bordered 18px composition: a cobalt illustration panel beside the white form on desktop, and a compact 132px artwork strip above the form below 800px. Inputs and the blue action are 52px high with 17px corners. Recovery and activation are separate full-width link rows with regular-weight Phosphor Key, UserPlus, and ArrowUpRight icons. Use Inter for all login copy; JetBrains Mono is reserved for the real workspace name.

The original model-generated `public/assets/illustrations/login-workday-blue.png` shows sculptural folded blue paper, a cyan sunrise, a blank planner, and a clock. Jose requested a stronger image after reviewing the previous orange illustration. This login art uses tactile shading while operational page illustrations keep their flat editorial style. It is decorative, with empty alt text, fixed intrinsic dimensions, responsive sizing, and its complete prompt in the asset manifest. It communicates no verified schedule or punch status.

Motion uses GSAP 3.15.0 with `@gsap/react` 2.1.2: a 1.3-second paper-lift entrance and 0.8-second headline reveal, followed by a restrained floating cycle (12px rise, 1.2-degree rotation, 2.5-percent scale, three seconds per direction). The visible 44px Phosphor Pause/Play control pauses the entire illustration timeline. Motion stops when the document is hidden or the artwork leaves the viewport. Reduced motion displays the static composition and hides the irrelevant motion control; switching preferences reverts the GSAP context. Content is visible before JavaScript; the form never animates or waits for artwork. Fine-pointer desktop input adds at most 8px horizontal and 6px vertical stage movement, with an eased reset on pointer leave. Touch users receive the same floating artwork without pointer effects. No scroll pinning or hover-dependent navigation. `src/app/login/login-motion.ts` drives both the application and the local visual export.

Login references:

- [Browserbase sign-in](https://mobbin.com/screens/ca1e3986-c0a9-436d-9447-b6fc9f985631): confident visual panel beside a clear form.
- [Replit sign-in](https://mobbin.com/screens/b75fa638-3243-4d4e-9cca-aee6d48307cc): focused form/art separation.
- [ShopBack mobile sign-in](https://mobbin.com/screens/a5f63e2a-29cb-466d-a53f-7867096747ad): compact fields and clear primary action.
- [21st Auth Section 1](https://21st.dev/@solaceui/components/auth-section-1): split authentication composition.
- [21st Sign In Form](https://21st.dev/@felipemenezes098/components/tsf-recipes-03): readable form hierarchy.
- [21st Nav List Card](https://21st.dev/@arihantcodes_1f7b8c4d/components/nav-list-card): icon and action link rows.

These are visual references, not imported authentication implementations. The 21st dashboard options remain relevant to the wider portal.

### Employee login refinement — 2026-10-12

Jose requested a quieter premium login and authorized updating the existing synthetic preview. These login-only rules supersede the prior Employee Login illustration, motion, form copy and accessory treatments above; recovery, reset and activation retain their existing design.

Use the original NEVORA wordmark with Workforce centered beneath it and no flame or boxed icon. Keep Inter and the approved cobalt/cyan identity. A static original architectural light study (`public/assets/illustrations/login-daylight-blue-v2.png`) replaces the floating paper planner; its portrait dimensions are 1024×1536, its prompt and hash are in the asset manifest. Reserve the art panel; the cobalt fallback and contrast scrim keep the exact Brighter work ahead slogan legible when imagery is unavailable. On mobile crop the still to a 144px strip. Do not apply the old motion controller to login; other authentication pages keep theirs.

Employee Login leads directly into Employee ID, Password and the centered Sign In action, with no explanatory paragraph or arrow. Recovery and activation keep their real links and accessible text. Use individually imported Phosphor LockKey and IdentificationBadge duotone icons in coordinated 40px ice tiles; link targets are at least 56px high. White form surfaces, subtle neutral fields, 24px composition corners and 14px controls define the local variant. Preserve error/activation feedback, pending state, native submission, password autocomplete and safe return handling. Scope all refinements to `.login-refinement-page` in `src/app/login/login-refinement.css`.

Reference: [Gusto sign-in on Mobbin](https://mobbin.com/screens/faab7a02-dc26-462b-b0f9-0a4a5245a65e) for focused authentication hierarchy and separated illustration; [21st Nav List Card](https://21st.dev/@arihantcodes_1f7b8c4d/components/nav-list-card) for a coordinated icon/link rhythm. No external auth component is imported. The 21st MCP server was unavailable in this session; its public reference was inspected instead.

## Forgot access

> **Visual rules superseded (October 20, 2026)** by Signature (SIGNATURE-SPEC.md). The recovery workflow and the Truthful Feedback Rule still hold.

Forgot access extends the approved `nevora-typeface-auth-blue-cyan` world with focused assistance and the same clean, cohesive composition. This is an ordinary extension, not a replacement visual world. The existing `login-*` color, type, spacing and component tokens now apply to Employee Login, Forgot access and New user account activation only. Reset access, assisted recovery and the orange portal retain their incumbent presentation.

**The Shared Authentication Scope Rule.** Use the shared `login-*` tokens only for Employee Login, Forgot access and New user account activation; preserve the wider portal, Reset access and assisted-recovery presentation.

### Layout and typography

Reuse the bordered split composition, white stationary form, compact mobile artwork strip, locally bundled Inter, real workspace identity and official lockup. The shell is capped at 1120px on desktop and 480px below 800px; the existing 18px frame and 52px/17px input/action geometry remain shared. Keep the exact **Brighter work ahead** slogan from `src/lib/brand.ts`. The recovery support sentence is “A little help getting back to your workday.” Recovery refinements in `src/app/forgot-access/recovery.css` are scoped to `.recovery-page`.

### Components and feedback

**The Focused Assistance Rule.** Keep Employee ID and Registered recovery email first, followed by Request recovery; keep the existing-proof path and Back to sign in visible, with assisted guidance in native expandable details.

Use the registered-email hint beside the email field. The assistance summary shares the access-row geometry and shows an explicit caret; opening it explains that a manager or Owner must verify identity before issuing a proof. The Back to sign in target is at least 44px high. The accepted receipt uses the shared ice surface and frame corners, with 24px padding on desktop and 20px on mobile. Its compact heading is 20px at weight 500; this is a recovery feedback detail, not a new global display role.

**The Truthful Feedback Rule.** Accepted feedback says “Request received” and retains the server's privacy-safe message; never claim email delivery or reveal account existence through copy or artwork.

Pending changes the stationary action label to “Requesting recovery…” and exposes a live status while controls are disabled. Accepted and error feedback receive focus and retain status/alert semantics. With JavaScript disabled, the unavailable recovery form stays disabled and shows the enable-JavaScript/assisted-recovery explanation; proof and return links remain usable. `src/components/recovery-request.tsx` owns this presentation while `AccountRecovery` keeps the existing request, state and lifecycle handlers. The public page uses `force-dynamic` so the workspace identity remains current.

### Illustration and motion

The original model-generated `public/assets/illustrations/recovery-access-blue.png` shows a folded-paper doorway, cyan sunrise, blank closed envelope and decorative key. It has empty alt text, fixed intrinsic dimensions and responsive sizing; the exact prompt, embedded metadata, hash and usage remain in the asset manifest. Artwork implies neither delivery nor recovered access.

`src/app/forgot-access/recovery-visual.tsx` reuses the unchanged `src/app/login/login-motion.ts` controller, including entrance, float, Pause/Play, reduced-motion static rendering, offscreen/document visibility gates and desktop fine-pointer drift. The form does not animate or wait for the artwork. The new recovery browser checks verify Pause and reduced motion. Offscreen pausing is inherited evidence from the unchanged login controller and preceding login audit; a physical hidden-tab runtime check remains outside the local certification.

### References

- [Tana recovery](https://mobbin.com/screens/c48722e2-c544-4e69-9443-de1d23834980): short request hierarchy and explicit return path.
- [Emergent recovery](https://mobbin.com/screens/a7fa3adc-a436-49ee-b82e-733c3e622b9c): calm recovery presentation and focused assistance.
- [ZARA recovery](https://mobbin.com/screens/7cc092e3-8d52-4843-b98b-a278bd55cdf3): concise desktop recovery hierarchy.
- [21st Forgot Password Form](https://21st.dev/@cnippet-dev/components/v-form-11): best-fit request/feedback hierarchy reference.
- [21st Reset Password Card](https://21st.dev/@diarmuradi/components/reset-password-icon-card): best-fit compact request-card reference.
- [21st New Password Form](https://21st.dev/@diarmuradi/components/new-password-2): later Reset access reference only.
- [21st Reset Password Form](https://21st.dev/@lavikatiyar/components/reset-password-form): alternative with a different code-verification workflow; it does not define NEVORA's proof workflow.

These are visual references. No paid component code was imported. See [the bounded review](docs/ui/2026-10-10-nevora-forgot-access-review.md) for candidate evidence and release limits.

## New user account activation

> **Visual rules superseded (October 20, 2026)** by Signature activation v3 (SIGNATURE-SPEC.md). The Registered Email Invitation Rule, proof handling and privacy rules still hold.

New user account activation at `/activate` extends the approved `nevora-typeface-auth-blue-cyan` world. Keep the existing workplace activation workflow and the shared split composition; this is an ordinary extension of Employee Login and Forgot access. Inter is explicitly pinned for this surface, with locally bundled JetBrains Mono reserved for the configured workspace identity. The orange portal, Reset access and assisted-recovery presentation remain outside this variant.

### Layout and typography

Reuse the 1120px desktop shell, bordered 18px frame, white stationary form and 480px-capped stack below 800px. The compact artwork strip retains a minimum 132px height and may grow with its content. The two password fields and invitation assistance determine the natural page height; let the form and footer scroll normally on compact screens. Preserve the shared 52px fields/action, 17px control corners, 14px labels, 16px native input text and cobalt keyboard focus. Activation hints use `activation-hint`; expanded assistance uses `activation-help-copy`. These are scoped supporting roles, not a new global type ramp. `src/app/activate/activation.css` scopes the extension to `.activation-page`; shared login/recovery CSS remains the baseline.

Keep **Activate account** as the form heading, “Open your email invitation, then choose a password.” as its supporting sentence, and the exact **Brighter work ahead** slogan in real HTML from `src/lib/brand.ts`. The artwork's desktop support copy is “Your first step toward a brighter workday.”

### Components and feedback

**The Registered Email Invitation Rule (Owner decision, 2026-10-14).** An Owner sends a one-use invitation to the existing employee record’s registered email. Present Create password and Confirm password, followed by Activate account. Employee ID and phone remain ordinary sign-in/contact facts; they are not activation proof. Creating a record without email remains possible, but sending its invitation requires a registered email. Do not add independent signup, alternate proof handoffs or automatic activation on opening a link.

The client captures a canonical invitation fragment transiently and scrubs the current URL/history entry before releasing it to the form, including replacement fragments on an already-mounted page. Replacing an invitation aborts the old request, clears the draft and fences old completions. Keep proof and passwords out of storage, rendered messages, diagnostics and return URLs. Only an explicit submit sends exactly proof/password to POST `/api/auth/activate` with `x-nevora-activation: 1`. Client confirmation checks matching passwords; the server owns password policy, one-use consumption and generic proof outcomes. Keep “At least 8 characters.”, new-password autocomplete and native required/minimum-length constraints. Only a known successful credential commit returns the claimant’s own server-derived Employee ID. Confirmed activation clears proof/password, shows that ID transiently for the recipient to retain, and waits for an explicit **Continue to sign in** action. Normal `/login?activated=1` retains only a validated safe destination; do not put the ID in a query, browser storage, outbound mail or diagnostics, and do not create a session automatically. Invalid, unavailable and uncertain responses contain no identity. Missing and unusable invitations have the same privacy-safe assistance. An uncertain outcome clears proof/password and asks the Owner to confirm account status and Employee ID. A recipient who knows their ID can try normal sign-in before requesting another invitation; no consumed-proof replay or blind resubmission.

**The Shared Password Visibility Rule.** One optional, explicitly labelled Show passwords/Hide passwords control toggles both password fields together. Keep `aria-pressed`, both `aria-controls` targets, regular 20px Phosphor Eye/EyeSlash icons and the shared keyboard focus. The 44px target sits inside the first 52px field with `activation-password-inset`; its `activation-password-toggle` corner is the enclosing 17px control corner minus that 4px inset. Reserve `activation-password-clearance` on the first field so text does not meet the icon. JavaScript is required for secure fragment handling. Without it, show assistance to use an enabled browser or contact the Owner; do not restore ID/phone activation.

`ActivationSubmit` accepts the explicit controller pending state, retaining `useFormStatus` compatibility, for a live polite “Activating account…” status, disables resubmission while pending and hides its arrow without changing geometry. Only the submit action is disabled; do not document all fields as disabled. Keep white labels on cobalt, the deep cobalt hover and static reduced-motion interaction treatment.

Invitation assistance explains that the workplace must first create the employee record and an Owner must send the registered-email invitation. The separate full-width “Already activated? Sign in” path retains the validated return destination without presenting manual navigation as confirmed activation. Use the established help typography and 52px return row. Phone formatting elsewhere is unchanged.

### Illustration and motion

The original model-generated `public/assets/illustrations/activation-welcome-blue.png` is a transparent 1536×1024 folded-paper still life: a cobalt doorway, cyan sunrise, blank ivory employee badge and open blank notebook. Empty alt text, reserved intrinsic dimensions and responsive contain sizing keep it decorative; it implies no successful activation. The manifest and embedded PNG metadata carry the exact prompt. The manifest SHA-256 is `26f962ecad03d759962291c68c6b6744ca61af4a9bb8c51d437f8be283baf813`.

`src/app/activate/activation-visual.tsx` reuses the unchanged `src/app/login/login-motion.ts` controller for entrance, restrained float, 44px Pause/Play, static reduced motion, offscreen/document visibility gates and fine-pointer drift. The form remains immediate and outside the artwork timeline. Local Chromium/WebKit evidence verifies Pause, reduced motion and offscreen behavior; a physical hidden-tab check is not certified.

### References

- [Calendly account setup](https://mobbin.com/screens/932bbfc5-82c8-4800-964a-5055a36d9967) and [Canny account setup](https://mobbin.com/screens/22a43d52-5a48-4907-9ca5-708696043f22): account setup hierarchy and focused primary action references.
- [Basecamp account setup](https://mobbin.com/screens/f1f8c0f0-3cf3-448f-8e45-dd9b105220e2): focused password-setup action reference.
- [21st Auth Form](https://21st.dev/@educalvolpz/components/auth-form): presentation/state reference; NEVORA keeps its stationary primary action.
- [21st Sign Up Form by diarmuradi](https://21st.dev/@diarmuradi/components/sign-up-2): password visibility reference.
- [21st Sign Up Form by cnippet-dev](https://21st.dev/@cnippet-dev/components/v-form-9): password/confirmation and pending-action hierarchy reference.
- [21st Sign up Form by axelwesselgren](https://21st.dev/@axelwesselgren/components/sign-up-form): fourth rendered gallery option.

These are visual references, not imported authentication implementations or approval for their signup/social/verification workflows. See [the bounded activation review and handoff](docs/ui/2026-10-10-nevora-new-user-review.md) for the historical four-option gallery, visual evidence and release limits. Its earlier ID/phone mechanics are superseded by the registered-email invitation rule above.

## Employee home references

- [Luma event list](https://mobbin.com/screens/571bccaf-ded6-4ff9-818b-1a00356d7e85): clear title, location, and date hierarchy.
- [Givingli date card](https://mobbin.com/screens/63358752-d05d-4453-b5e9-fd524e2760ef): compact date tile beside readable event copy.
- [Square workforce overview](https://mobbin.com/screens/db67dd90-e64c-4989-b7d3-f6dd06a0d8bb): restrained surfaces and operational metrics.
- [21st Dashboard Activities](https://21st.dev/@uniquesonu/components/dashboard-activities): agenda row inspiration.
- [21st App Dashboard Layout](https://21st.dev/@shadcnstore/components/app-1): desktop hierarchy option.
- [21st Coach Scheduling Card](https://21st.dev/@isaiahbjork/components/coach-scheduling-card): date/time treatment option.

These are references, not new product workflows. No paid component code or external AI generation was retrieved. Preserve NEVORA's schedule authorization, clock polling, refresh behavior, safe navigation, and unavailable-state messaging.


## Authentication family refinement — 2026-10-12

> **Visual rules superseded (October 20, 2026)** by Signature (SIGNATURE-SPEC.md). Kept as history.

Jose approved the still Employee Login and requested the same considered treatment for Forgot Access and Activate Account. These current rules supersede the older recovery/activation artwork, motion, introductory copy, arrows and geometry above. Login keeps its approved photographic hero and rendered geometry. The operational portal retains its presentation; Reset access now joins this family as described below.

AuthBrand is the reusable authentication identity: original NEVORA wordmark, no boxed flame, Workforce centered below. Treat this as the standard for subsequent page refinements; retain the configured workspace and Velani ownership. AuthAccessSymbol supplies the exact same Phosphor LockKey/IdentificationBadge duotone icons used on login. The refined 54px controls, 14px control corners, 24px composition corners and neutral fields are shared through `src/app/login/auth-refinement.css`, requiring `.auth-refinement-page`. The earlier `login-refinement.css` was promoted without changing login's style declarations.

Forgot Access and Activate Account use neutral #F1F4F8 still-art panels with dark HTML Brighter work ahead headings. Original transparent studio edits show only envelope/key and employee badge/notebook respectively. Their fixed dimensions are 1536×1024; use contain, empty alt text and reserved space, with no animation or Pause control. Mobile keeps a 144px compact panel with the title beside the still. Prompts and SHA-256 are in the asset manifest. The shared motion controller remains available for older assets and other surfaces.

Both form headings use title case and lead directly into their fields. Recovery email has a properly associated label and a native details Info disclosure for the registered-email explanation; keep it closed by default and usable by keyboard/touch without JavaScript. The summary is 44px, the anchored explanation is 13px/1.6 on a white 14px-corner surface and fits small viewports. Its explanatory ID remains available to assistive technology. Recovery code navigation reuses AuthAccessSymbol with no trailing arrow.

Assisted recovery and employee-detail guidance use native details with a thin circular Plus/Minus indicator rather than a caret. Their summaries remain at least 56px high; open/closed status is real browser state, not a cosmetic fake. Plain text sign-in return links have 44px targets and visible keyboard focus. The four activation fields, phone-on-file hint, eight-character password hint, shared password visibility control, native submit/pending state, generic errors and safe return destination remain intact. AccountRecovery still owns request handling, aborts, disabled hydration state, privacy-safe accepted feedback and focus on outcomes. Never imply email delivery or account existence.

[ZARA recovery on Mobbin](https://mobbin.com/screens/7cc092e3-8d52-4843-b98b-a278bd55cdf3) and [H&M recovery on Mobbin](https://mobbin.com/screens/fff66ab1-7532-4fac-83dc-5ad237fd7348) informed concise form hierarchy. The public [21st Forgot Password Form](https://21st.dev/@cnippet-dev/components/v-form-11) was inspected as a state/hierarchy reference; the 21st MCP is not exposed. Keep NEVORA's own authentication implementation and form contracts.

## Set a New Password refinement — 2026-10-12

> **Visual rules superseded (October 20, 2026)** by Signature (SIGNATURE-SPEC.md). Kept as history.

Jose requested the same approved authentication treatment at `/reset-access`. These rules supersede the earlier reset illustration, animation and introductory copy. Use AuthBrand with centered Workforce, the shared refinement geometry and a neutral still-art panel. `reset-key-still-v2.png` is an original transparent 1536×1024 imagegen edit showing only a cobalt physical key; the doorway and sunrise are removed. Keep the image stationary, contained, decorative and secondary to real HTML. Retain the original asset for rollback; manifest records the full prompt and SHA-256.

The heading is **Set a New Password**, immediately followed by Recovery code, New password and Confirm new password. Move recovery-link/paste guidance into the existing native 44px Info disclosure, closed by default, retaining its explanatory ID. Keep the eight-character hint visible because it describes a password constraint. Use shared 54px fields/action, 14px control corners, the inset 44px Eye/EyeSlash control, and the native 56px assistance disclosure with AuthDisclosureSymbol. Return, recovery-request, error and success links have no decorative arrows.

Preserve proof URL-fragment autofill/removal, the 43-character code constraint, both new-password autocomplete fields, shared password visibility, matching-password handling, request/abort lifecycle, pending hydration/resubmission restrictions, uncertain/invalid feedback, focus on outcomes and confirmed-success receipt. AccountRecovery and the reset API contract remain unchanged. Visual QA must not create or reset real credentials; existing rendering tests cover pending, mismatch, invalid, uncertain and confirmed states.

## Home and shared portal refinement — 2026-10-12

Jose approved the authentication refinements and explicitly requested a calmer manager/Owner Home, removal of the signed-in role badge, original wordmark/centered Workforce across portal headers, and blue consistency across the website. The current authenticated portal palette supersedes the historic orange portal rules above: primary/links #0756D9, hover #003AAE, soft accent #EDF4FF, canvas #F7F8FA, inset #F4F6F9, border #E3E7EE, white panels and existing ink. Define it at `.app-shell.nevora-portal` through portal-refinement.css. Functional warning/danger/success colors keep their semantics. White text is required on blue brand actions. Keep local Inter/JetBrains Mono and Phosphor icons. No analytics, new services or dependencies are introduced.

Shared portal chrome uses a light sidebar and the original NEVORA wordmark with centered Workforce (AuthBrand). Remove the flame tile and signed-in role labels from header/profile chrome. Keep role authorization and role-dependent destinations unchanged. The mobile management header has only Notifications and a 44px three-line menu; Updates moves into that native menu and remains in desktop navigation. Device settings remain reachable from profile/menu when the existing feature is enabled. Notification counts retain current-read/unavailable semantics. The notification icon is a regular Phosphor BellSimple; the menu is a matching List icon. Both use neutral color at rest and the same blue active/focus treatment.

Manager/Owner Home starts with the greeting/workspace and existing selected-week controls, then its existing six view destinations. Three weekly planning metrics show the actual sum of planned shifts (including drafts), availability received/active employees, and locations with explicit PUBLISHED schedule status. Never infer publication from readiness or add historical/fabricated trend percentages. This server-authorized planning data is separate from current clock activity and the private Action Center projection.

Needs attention is a compact protected queue with the same all/category filters, grouping, bounded preview, expansion, exact review destinations, current counts, refresh and offline/paused/denied handling. About these actions remains available. Recovery tools move into a native Plus/Minus disclosure. Recorded clock activity and weekly planning sit alongside the queue on wide screens, then follow it in document order on mobile. Existing native details, keyboard focus, source/observation explanations and real empty/error/loading states remain. Use 20px portal panel corners, 14px control corners, at least 44px actions and restrained 160–180ms feedback; reduced motion is static.

References inspected: [Square staff availability](https://mobbin.com/screens/f754f017-d74c-40f2-a016-e2eabaf6b518) for quiet grouped navigation, [Gumloop tasks](https://mobbin.com/screens/83b1ece5-39fa-4fbc-8b3c-e80425192ad5) for a focused filter/list hierarchy, and [Gusto documents](https://mobbin.com/screens/f97bf816-0c98-4b01-9ce3-fb1455e2c1b4) for calm header/content separation. These screens are presentation references, not imported workforce workflows. The public [21st App Dashboard Layout](https://21st.dev/@shadcnstore/components/app-1) was inspected; its MCP was unavailable and no component package was installed.


## Mobile management Home — 2026-10-13

Jose requested mobile Home only using [Gusto Mobile Home](https://mobbin.com/screens/fa4081e0-675f-467a-aa70-8e7b16148c00) as the reference. This scoped variant supersedes the prior phone Overview above at widths <=760px; preserve desktop, the five other management views, employee/lead Home and sibling pages. Keep the original inverse NEVORA wordmark and centered Workforce, existing local Inter and Phosphor family. A compact deep-blue masthead (#062959) sits behind one overlapping white weekly-schedule card. Use the existing portal blue for the single View schedule action, quiet task/clock cards and a plain white five-tab navigation bar. Active tabs have a restrained soft-blue wash plus glyph, weight and aria-current, so color alone does not carry selection.

The schedule card reuses actual selected-week planned shifts including drafts, received availability/active employees and explicit PUBLISHED locations. Next/previous controls and all route links retain the selected week. Needs attention starts with current protected category counts and an optional Review tasks disclosure; hide counts/names when the protected snapshot is unconfirmed. Keep the existing grouping, preview limit, Show all, category URL state, source explanation, review destinations and Recovery tools. Preserve the disclosure choice through refresh without retaining private contents. Recorded clock activity is separate; weekly planning detail is optional. The four Home team-view rows preserve Attendance, Team, Requests and Activity destinations; Schedule remains the primary action.

The mobile More control uses a regular Phosphor UserCircle and a native popover positioned as a compact bottom action sheet, with a visible Close navigation control. Keep Enter-to-first-link, Escape-to-trigger, light dismissal and current role-owned destinations. The default hide rules must beat global button SVG styles; only this Home variant reveals the UserCircle. Other mobile pages retain their existing List menu alone.

Mobile tokens live together in manager-home-mobile.css: inherited canvas/white/ink/secondary/accent, 16px outer inset, 20px card radius, 12px selection radius, 999px primary pill, 17px main body/actions, 15px secondary copy and 20px card titles. Keep 44px minimum targets and 120ms interruptible feedback; reduced motion removes scale/transition. No ornamental animation, demo feeds, fake trends, new data readers or new dependencies.

[21st Quick Actions Grid Drawer](https://21st.dev/@cnippet-dev/components/v-drawer-15) and [Dashboard Activities](https://21st.dev/@uniquesonu/components/dashboard-activities) supplied retrieved card and mapped-action anatomy through the authenticated 21st CLI catalog. The MCP was not exposed. Adapt these patterns to NEVORA's real React/CSS/routes rather than importing their demo feed, timers, icon family or dependencies. Mobbin's Gusto screenshot is inspiration and QA evidence, never a rendered application asset.

Verification is responsive mobile web on the synthetic preview. The incumbent is light-only; native iOS touch/DPR/notch and browser reduced-motion emulation were unavailable. Do not claim those were tested. See docs/execution/2026-10-13-mobile-home-refinement.md and the companion preview report for fresh evidence, independent reviewers and deployment state.

## Remaining mobile workforce pages (2026-10-13)

The user approved mobile Home and authorized its extension across the remaining mobile website. This supersedes the older rule that other mobile pages retain a List menu. At <=760px, authenticated routes other than /app use data-mobile-workforce="true". All Home views and authentication retain their approved world. Desktop retains the incumbent layout. The public Clocker has a separate data-mobile-clocker scope.

Use the original inverse NEVORA wordmark with centered Workforce, deep-blue masthead, one notification bell, and a regular Phosphor UserCircle for management navigation. Native action popovers become bottom sheets with a visible Close actions control; contextual triggers use Phosphor DotsThree with the original accessible name. Keep role-owned routes, keyboard focus, light dismissal and Escape behavior.

The mobile-workforce.css token family supplies #062959 masthead, #0756D9 action blue, #EDF4FF selected wash, #F7F8FA canvas, white cards, #111827 ink, #4B5563 secondary text, 16px outer inset, 24px group gap, 20px cards, 14px controls, 17px main labels/actions, 15px supporting copy and 24px page titles. Retain local Inter/JetBrains Mono and the existing Phosphor icon family. No ornamental media or animation.

Scheduling uses a single-row, horizontally scrollable day strip; the page itself must never overflow. People and settings use grouped rows with quiet separators rather than nested bordered cards. Timecards expose totals/issues before an optional Review timecard disclosure. Payroll population detail is optional only when a confirmed review is present; busy/retry states reveal its existing content. The same DOM children remain visible on desktop and print. Existing protected readers, current-actor checks, retry commands, approval rules, privacy clearing, and mutation handlers remain authoritative. Timecard refresh may remount cards and reset their local disclosure choice; no private data is retained to preserve it.

Mobbin references are inspiration, not pixel-clone targets: Gusto pay history 06042184-b5dd-4e9c-be17-f969ee4b6819, paycheck b9bf269f-2d5e-4f19-9ada-338ae6cdebdf, grouped fields f09f34c2-f06b-4dd1-b234-2ba87a2d665d, time-off 1d88efc1-af34-41ec-a9d0-641d625044c9 and 615a1c68-9a32-4425-90eb-17f6a318a269. InsightTimer 71782ac6-9f21-4620-8cc7-e1d53c6f57c0 supplies selected-day anatomy; Mindtrip 3c9062c0-27d9-4379-92c0-156da56b853c supplies date/time sheet organization.

Actual 21st component code retrieved through its authenticated CLI catalog: Preferences Card 30553 (ssychui), Calendar 34716 (halaska-studio), Sheet 35214 (kevingirelli). Adapted grouped rows/calendar states/sheet exit anatomy to native existing components; no demo data, dependencies or hosted AI generation. 21st MCP was not exposed in this session. Screenshots never become rendered page assets.

Scope/QA:41 remaining route patterns, actual employee and lead variants, phone sizes320/390, desktop1440 plus breakpoint checks. This is a light-only responsive web preview; no native iOS, touch/DPR, dark-mode, reduced-motion emulation or 200% browser zoom claim. Source-backed reduced-motion rules remain. Browser tests use an owned synthetic fixture, no real messages, credential edits, payroll processing or customer-data changes.

## Employee My Time and Timecards — approved refinement (2026-10-13)

> **Superseded (October 20, 2026)** by Signature phase 1 (SIGNATURE-SPEC.md). Kept as history.

Jose approved the visual proposal for these two employee mobile pages, with coordinated color and consistent typography/alignment. This is a bounded successor to the mobile-workforce rules above. Require role EMPLOYEE and exact `/app/my-time` or `/app/timecards` via `data-employee-corporate="true"`; apply presentation only at screen widths <=760px. Home, authentication, sibling routes, Lead/Manager/Owner and desktop keep their incumbent presentation. The wider employee polish plan remains deferred.

**Update, October 19, 2026 (premium rebuild, P3-WR-09):** Leads use the Employee app, so this My time and Timecards presentation now applies to role LEAD as well as EMPLOYEE. Managers and Owners are unchanged.

`employee-mobile-corporate.css` holds the scoped component/state tokens: existing #0756D9 action, #003AAE hover, #062959 masthead, #EDF4FF selected/totals wash, #F7F8FA canvas, white groups, #111827 ink and #4B5563 support. Keep local Inter and the original Phosphor family. Use 16px page inset/group corners, 24px group gaps, 12px control corners, 48px peer actions, 52px fields and 44px quiet targets. Type uses 24px page,20px section,17px actions,15px supporting copy,30px totals (27px under360px). Focus, hover, active, disabled and reduced-motion variants share tokens. Do not add decorative panels, motion or mixed accent palettes.

My Time has one live Current Status/Today composition. Its white status area leads into soft-blue Today totals; routine empty information has no nested gray box. Keep the period shortcut beside the page title, then status copy, freshness/Refresh, native Record details, Today, Recent Entries and Corrections in the same visual and keyboard order. Record details contains the exact observation seconds, timezone and polling cadence, closed by default only on this phone scope. Paused/denied states clear private records before display. Native entries retain exact punch times, named breaks, dates and correction controls. At320px Completed remains one line; each clock value and its AM/PM is an unbroken inline group, while ranges wrap between groups and retain overnight dates. No duplicate controller or correction form tree.

Timecards retains native controlled period fields and separate Choose/Refresh handlers. Peer buttons have the same48px geometry; only the visible mobile Refresh label is shorter, while its accessible name remains Refresh timecards. The quiet correction row stays before the timecard in DOM and visual order. The white card emphasizes recorded and break totals before review detail. Period-open alone is neutral Period information; genuine unresolved issues use a restrained #FFF8EB wash with #7A4B15 text. The typed presentation helper retains every original issue in order and never changes eligibility, revision, approval or retry rules. Expanded record/source labels remain readable at15px. Preserve the original desktop copy/classes and natural trailing status badge.

Gusto Mobile [paycheck detail](https://mobbin.com/screens/b9bf269f-2d5e-4f19-9ada-338ae6cdebdf) and [time-off detail](https://mobbin.com/screens/615a1c68-9a32-4425-90eb-17f6a318a269) informed grouped hierarchy and restrained color, as composition references rather than timesheet pixel targets. Actual21st sources retrieved through the authenticated catalog CLI supplied native ports of Button143, Input167, Button Group8608, Item8663, Card15582, Badge27366, Accordion494, Separator1556 and Alert1170. Their source snapshots are retained with the proposal/evidence. The MCP was not exposed; no package or hosted AI generation was used. See [execution and verification](docs/execution/2026-10-13-employee-time-mobile-refinement.md) for current evidence and preview state.

## Gusto Home — 2026-10-15

Jose rejected a blue-portal refinement as not Gusto-like enough and approved Gusto's layout and palette for the manager/Owner Home Overview, at all widths. This section supersedes, for that view only, the 2026-10-12 Overview rules (tab row, three planning metrics, week chart) and the 2026-10-13 mobile Home masthead/accent colours. Every other route, Employee/Lead Home, sibling Home views (Attendance, Schedule, Team, Requests, Activity) and authentication keep the portal blue.

Tokens live in `src/components/manager-home-gusto.css`, scoped to `.app-shell.nevora-portal:has(.manager-portal-home)`: teal accent #077572 (hover #055C5A, text on wash #07605F), wash #E7F3F2, phone masthead #1C4A47, ink #1C1C1C, muted #5F6368, border #D7D9DC, hairline #ECEDEF, white canvas, coral #E1553F for urgent task bars only, 6px desktop task cards and 12px phone cards. The same block remaps the portal tokens so the sidebar, focus rings and buttons are teal on Home. Inter/JetBrains Mono, Phosphor icons and the NEVORA wordmark are unchanged.

Overview content: time-of-day greeting in the workspace time zone and one subtitle; a Tasks column (the existing Action Center with the same filters, grouping, preview limit, URL state, provenance and Recovery tools) whose items are bordered cards with a left accent bar and a teal "›" text link; a plain right rail with This week (selected-week planned shifts including drafts, availability received/active employees, explicitly PUBLISHED locations, week arrows and View schedule), Clocked in now, and Shortcuts (Attendance, Team, Requests, Activity, keeping `?week=`). The Overview no longer renders the tab row, KPI strip or weekly chart; the other views still render the tab row. A verified-empty task source shows "You’re all caught up" above the unchanged checked-sources sentence; unconfirmed states never show it. Phones keep the masthead/overlapping-card structure, 17px/15px type tokens, 44px targets and the Review tasks disclosure, with teal link rows and a teal active tab without a wash.

References: Gusto web Home on Mobbin 40dc9c69-d27f-4616-bafb-0efbaaec4347, 1a6001a9-476b-4011-8e29-c2b84efbf2fb, c7f9f6bb-e33a-47a2-95c4-3cfac53c32f4; Gusto Mobile Home fa4081e0-675f-467a-aa70-8e7b16148c00. Composition and colour references only; no screenshot or Gusto asset is rendered.

### Home system refinements (Batch 1) — 2026-10-15

Jose gave Claude authority over NEVORA UI decisions, including overriding earlier rules in this file. These refinements apply to the manager/Owner Home and supersede anything above that conflicts with them.

- **Type:** five sizes (28 display, 20 section, 16 body, 14 small, 12 caption) at weights 400/500/600 only, with tabular figures for all numbers. Phones keep the 17px body and 15px caption tokens.
- **Buttons:** three tiers. Primary is a solid teal fill. Secondary is white with a #D7D9DC border and 8px radius. Tertiary is teal text, used for Refresh and "›" links. All share 120ms background/press feedback, removed under reduced motion. Every disclosure uses one Phosphor CaretDown that rotates when open; the +/− symbol is no longer used on Home.
- **Vocabulary:** "tasks" everywhere (headings, filters, counts, statuses, accessible names). Groups read as one sentence ("10 employees haven’t submitted availability") with a "Review" chevron. Rows inside a group show only the item sentence and its link. "Showing n of n" stays as a live status but is visually hidden when everything is visible. Timestamps read "Updated 4:49 PM", without seconds. Labels use sentence case ("On floor").
- **Numbers:** availability and published locations read "n of total" over a 4px teal progress bar. The text carries the meaning and the bar is aria-hidden. Count badges appear only when they add information; the "Clocked in now" badge is hidden at zero. Zero activity is one line: "No one is clocked in right now."
- **Organization:** category filters appear only when two or more categories have tasks (or a filter is active). Recovery tools moved from the task list into Shortcuts as Clocker recovery and Account recovery. "About these tasks" is a small info disclosure. Recent activity (latest published-schedule revision, when present) sits in the rail between Clocked in now and Shortcuts.
- **Sidebar (Home):** 40px rows, 14px labels, 20px icons, muted 12px group labels, teal left bar plus wash for the active item, a compact profile row, and only the platform credit in the footer (the workspace name leads the top bar). Moving the profile into a top-right menu is deferred to the portal-wide pass, because existing QA scripts sign out via `.sidebar-logout-row`.
- **Mobile tab bar:** the preview uses the production "Shifts" label for Shift requests.

### Portal-wide Gusto system (Batch 2) — 2026-10-15

> **Partly superseded (October 20, 2026).** Employee and Lead pages now use Signature (SIGNATURE-SPEC.md); Manager and Owner use clean manager v3 (`docs/product/specs/clean-manager/spec.md`, `--cm-tint #087571`). The Gusto tokens remain the base layer and the B1 default.

The Gusto palette and system now cover every authenticated portal page, not only Home. They are defined in `src/app/app/portal-gusto.css`, imported after `portal-refinement.css`. This supersedes the portal blue (#0756D9 / #003AAE / #EDF4FF / #062959) and the mobile-workforce and employee-corporate blue tokens. Authentication (login, forgot access, activation) keeps its own blue world until it is reviewed separately.

- **Tokens:** teal accent #077572 (hover #055C5A; #07605F for text on the #E7F3F2 wash), ink #1C1C1C, muted #5F6368, border #D7D9DC, hairline #ECEDEF, inset #F6F7F8, white canvas, dark-teal phone masthead #1C4A47. The legacy portal aliases (`--design-*`, `--nevora-*`, `--nuvora-*`, `--coffee`, `--blue`, …) map onto these. Card radius is 12px, control radius 8px.
- **Type:** page h1 28/500, h2 20/500 in ink, h3 at 600, tabular figures in tables/definitions/times. Headings on coloured banners keep their own white text.
- **Buttons:** primary teal fill with white label, secondary white outline, ghost teal text. All use 8px radius, 120ms feedback and a .98 press, with no motion under reduced motion. Form controls get the hairline edge, teal focus ring and teal checkbox/radio accent.
- **Chrome:** white top bar with the workspace name, a borderless bell and a new top-right **account menu** (avatar initials, name, "Signed in as", Your profile for Employee/Lead, Profile and device settings when enabled, Sign out). On desktop the account menu replaces the sidebar profile and Sign out rows. Phones keep account actions in their existing menus. The compact sidebar (40px rows, 14px labels, 20px icons, muted group labels, teal bar plus wash for the active item, credit-only footer) applies on every page. Phone tab bars mark the active item with teal glyph and label only.
- **Accessibility:** axe (WCAG 2.2 AA rules) reports no violations on Owner/Manager/Employee Home at 1440px and 390px. The employee arrival date is white on the teal banner.
- **QA:** `scripts/payroll-workflow-ui-qa.mjs` now signs out through the account menu.

#### Real-data verification and contrast pass — 2026-10-15

The accent moved from #0A7E7E to **#077572** (5.5:1 on white, 4.9:1 on the #E7F3F2 wash) so teal text passes AA on every wash. Solid teal fills always carry white text. Earlier component rules that paired dark ink with the primary fill (made for the old orange) now use #FFFFFF. Page-local orange tokens and tints in portal stylesheets map to the teal ladder. The public Clocker kiosk shell and the authentication theme are unchanged. The management sidebar label for `/app` is "Home". The schedule roster's labelled shift container has `role="group"`.

Verified on an owned, disposable local PostgreSQL runtime with fictional accounts and payroll fixtures, with push delivery disabled. It was a separate instance; the existing preview runtime was not touched. The check covered 77 routes for Owner, Manager, Lead, Employee and the payroll owner/employee at 1440px and 390px: 154 page loads, each with zero axe WCAG 2.2 AA violations, no document overflow, no visible control under 44px, no client or server errors, and no remaining legacy blue or orange.

#### Phase 2: language, dates and empty states (2026-10-15)

The portal follows `docs/design/voice.md`.
- **Labels:** about 80 Title Case labels moved to sentence case. Exceptions are proper nouns and acronyms (NEVORA, Clocker, PIN, ID, Apple/Google Calendar), "Sign In", and the status words shared with the public Clocker kiosk ("Clock In", "Clock Out", "On Break", "Clocked In", "Off Clock", "Try Again"). The kiosk's buttons and headings are sentence case too (NV-173, Jose, Nov 10, 2026: "Check action status", "Retry same action", "Refresh clock state", "Verify your PIN again", "Clock In recorded"); only these exempt words keep their Title Case there. QA scripts and tests follow the new labels.
- **Links:** in-app links use a caret; the external arrow only marks links that leave NEVORA or open the Clocker URL.
- **Dates:** people see `formatDisplayDate` ("Tue, Oct 6") and `formatDateRange` ("Sep 28 – Oct 4, 2026") from `src/lib/date-utils.ts`. Payroll runs, backlog, settings and My pay no longer show ISO dates. Freshness lines read "Updated 7:31 PM"; the employee record-details disclosure keeps exact seconds.
- **Empty states:** `src/components/empty-state.tsx` (structure adapted from the 21st "Empty" block) is the empty-state pattern. Older full-panel variants share its look through `portal-gusto.css`.
- **Colour:** the remaining brand-peach tints (#F8EAE5, #FFF8F5) map to the teal ladder. Payroll's error state uses a red tint, and semantic warning and error colours are unchanged.

#### Phase 3: motion and materials (2026-10-15)

`src/app/app/portal-motion.css` and `src/components/sheet-gestures.tsx` follow Apple's fluid-interface guidance and Emil Kowalski's rules: interruptible transitions, motion from the trigger, and no motion on frequent keyboard paths.
- **Menus:** grow from their trigger corner over 150ms with a strong ease-out, from 0.96 scale with a fade, and close in 110ms. Uses `@starting-style` and `allow-discrete`.
- **Phone sheets** (manager More on workforce pages and Home, employee More): a grab handle, a slide up over 320ms on the iOS drawer curve `cubic-bezier(.32,.72,0,1)`, exit by the same path, and a dimmed backdrop. Swipe down to dismiss: 1:1 tracking from the grab point with pointer capture, single touch, rubber-band resistance upward. A sheet closes past 30% of its height or on a flick (over 0.11 px/ms and at least 24px); otherwise it snaps back from its live position. The click after a dismissing drag is suppressed.
- **Disclosures:** `details` animate their height through `::details-content` with `interpolate-size` where supported. The mobile Review disclosure fades in.
- **Materials:** the desktop top bar is sticky frosted glass, and its hairline edge appears only after 32px of scroll (scroll-driven animation, static fallback). The phone tab bar is frosted. Reduced transparency and increased contrast fall back to solid white, the latter with an ink edge. Reduced motion keeps fades and removes movement.

#### Phase 4: feedback and states (2026-10-15)

- **Toasts** (`src/components/toaster.tsx`): bottom-right on desktop and above the tab bar on phones, with a 4.5s life that pauses on hover, focus and hidden tabs, and a dismiss button. `toast()` is called only after confirmation, for example payroll receipts ("Payroll revision approved", "Statements published to employees"). Page-level redirect banners (`.form-success` with role="status") are presented as toasts by CSS and stay in the DOM. One-time success flags (`submitted`, `reviewed`, `published`, …) are removed from the URL after each navigation so a reload doesn't repeat them.
- **Skeletons** (`src/components/skeleton.tsx`): task cards and clock rows show content-shaped placeholders while loading, with a quiet status caption ("Loading tasks…"). Static under reduced motion.
- **Inline validation** (`src/components/form-validation.tsx`): native constraints on every portal form report under the field on blur or submit ("Enter employee ID", "Choose primary location"), clear as soon as the value is valid, and focus the first problem in document order. Errors are linked with `aria-describedby`/`aria-invalid`, and the browser bubble is replaced. Server validation remains authoritative.
- **Pending versus optimistic:** approve and decline already show pending labels ("Approving…", "Processing…") and lock while busy. Authority-checked decisions are never shown as done before the server confirms them.
- **Success moments:** publishing a schedule shows a success panel ("Main Office published. Employees can now see their Oct 12 – Oct 18 shifts in NEVORA.") with "Send an update" and "Back to Home". Payroll approval shows "Approval recorded" with the revision, the period and the next step.

#### U0: foundations (2026-10-15)

First phase of the full implementation plan (mobile first, enjoyable, customizable within limits).
- **Phone chrome:** `themeColor` and the web manifest use the masthead teal `#1C4A47` with a white background, so the phone status bar matches the portal header.
- **Offline page** (`public/fuel-portal-offline.html`): white canvas, a teal line illustration, "You're offline", "Reconnect to see your schedule and keep working." and a teal "Try again" button (48px, 8px radius). The service-worker cache moved to v4 so phones pick it up.
- **Route skeletons** (`src/components/route-skeleton.tsx` and `loading.tsx` in schedule, requests, requests/hub, exchange, timecards, payroll, my-pay, my-time, employees, updates, notifications and reports): page-shaped placeholders while server data loads. The shape is set by `data-shape`: a 7-day grid for schedule, cards for pay, time and reports, and lists elsewhere. Each announces "Loading [section]…" through role="status". Static under reduced motion. Home keeps its own client loading state.
- **Illustrations** (`src/components/illustrations/`): six spot drawings (empty-schedule, all-caught-up, payday, open-shift, offline, setup-checklist), drawn as one-weight lines in `currentColor` on a wash disc, so a company brand colour carries through without new artwork. `EmptyState` takes `illustration` for full-panel moments, such as the first-run team schedule. Small inline empties keep the icon tile. Under increased contrast the disc is removed.
- **Phone type floor:** below 767px, the small and caption type roles are 15px. Desktop keeps 14px and 12px. Hard-coded sizes on older components are not covered yet; they are handled as each surface is rebuilt (U2–U4) and in the token consolidation (U10).

#### U1: navigation and shared tabs (2026-10-15)

- **Phone tab bar** (`mobileTabsForRole()` in `src/lib/navigation.ts`): every role gets four destinations plus More.
  - Employees and leads: Home · Schedule · Requests · Pay (Hours while payroll is off) · More.
  - Managers and owners: Home · Schedule · Requests · Team · More.
  - Each tab owns the sidebar destinations that light it up. Availability and shift requests light Requests; My time lights Pay; anything without a tab lights More.
  - The manager More menu moved from the header into the tab bar. It keeps its id and its "More navigation" name, and opens as the same bottom sheet. More lists everything that has no tab, in sidebar order. The desktop sidebar is unchanged.
- **Section tabs** (`src/components/section-tabs.tsx`, drawn by the shell from `sectionTabsFor()`): one underline row between pages that share a place, each a real URL.
  - Requests: Time off · Shift requests · Availability, plus Overview for employees.
  - Time and pay: Timecards · Payroll runs · Time exports · Payroll settings. These tabs replace the payroll-only `pw-tabs`, and only destinations the role can open appear.
  - Pay for employees with payroll: Statements · Hours.
  - Nested pages (forms, details) show no tabs. On phones the row scrolls sideways instead of wrapping, keeps the current tab in view, and fades the edge that has more tabs. Tabs are 44px tall with a 2px teal underline and visible focus, and are static under reduced motion.
- **Words:** "My Time" became "My time" everywhere it showed.
- **Links:** manager time-off links and review redirects use `?tab=pending` instead of the unrecognized `?tab=team`. People land on the same Pending view.
- **Tab bar material:** the frosted phone tab bar is now 92% white, up from 82%. A teal element scrolled under the active tab had dropped its label to 4.26:1; at 92% every label stays at 4.5:1 or more over any content.
- **Deferred:** the manager Requests tab becomes Inbox, with one badge, when `/app/inbox` ships (U4).

#### U2: employee Today Home (2026-10-15)

> **Visual rules superseded (October 20, 2026)** by Signature Home (SIGNATURE-SPEC.md). Data and accuracy rules still hold.

Reference: the Future Pro home on Mobbin (time-of-day greeting on a light background above one coloured event card), adapted to NEVORA tokens.
- **Arrival:** employee Home drops the teal hero, so the next-shift pass is the one brand-colour moment under the teal app bar. The line under the heading reads "Good morning · Thursday, October 15, 2026" in the workspace time zone. The live Home still receives no name, by design; the "Hi, Alexandra." heading appears only where a name is supplied, as in the preview.
- **Next-shift pass:**
  - A diagonal gradient from the accent to the masthead, with white type, a soft light bloom, and a perforated stub (dashed rule and side notches in the page colour) before "View schedule".
  - "Today" or "Tomorrow" leads the date, counted from when Home was read.
  - A countdown pill ("Starts in 9 h 11 min") updates each minute after the page loads. Screen readers skip it, since the start time is the accessible fact.
  - The countdown is absent from server markup and from shifts already started.
  - No published shift, or an unavailable schedule, keeps the calm white card.
  - Increased contrast flattens the pass to the masthead colour; forced colours turn it into an outlined card.
- **To do:** each row has a 40px icon tile by kind (schedule, swap, time off, correction, update). "Required review" is a teal chip. With two or more items the card shows a stacked edge.
- **Quick actions:** four tiles, two per row, placed after To do and before Recent updates: Request time off, Swap a shift, Update availability, My time.
- **All set:** "You're all set." sits beside the all-caught-up illustration.
- **Footer:** "Updated 4:49 PM" with "Refresh home". The footer carries `data-home-updated`.
- **Phone type:** everything on Home is 15px or larger on phones, except the "Published" and clock status chips (14px).
- **Script contracts kept:** "Loading Home…", "Refresh recorded time", "Clocked In", `data-home-state`, `data-home-group`, `data-home-refresh`, "Refresh home"/"Retry home", "You're all set.", "Scheduled now", "No upcoming published shift", and next shift before To do.
- **Deferred:** a new pay statement in the pending stack needs a payroll read on Home. It moves to U6, where the Payday moment is wired to My pay.

#### U3: schedule (2026-10-16)

- **Employee: My shifts | Open shifts.** A segmented switch on real URLs (`/app/schedule?week=…` and `&view=open`) sits under the heading. Open shifts shows its available count, also announced to screen readers.
  - **My shifts:** the week agenda as before. The "Shift requests" link moved from the header into the "Planning ahead?" footer, so shifts sit higher on phones.
  - **Open shifts:** the same eligible, claimable coverage offers that the shift marketplace lists (`listOpenCoverage`, actionable and open). It also lists this person's own claims that are waiting for a manager, marked "Requested · waiting for approval".
  - Each card shows a date tile, the time, the location and position, and a link: "View and claim" or "View request". Claiming stays in the existing marketplace flow.
  - An empty list shows the open-shift illustration; a failed read says "Open shifts unavailable", never empty.
  - The page notes that claiming sends a request to your manager. Eligibility reasons wait for B3.
- **Manager: status chips.** Each location tab shows Published, Draft, or Not started from `listScheduleStatuses`, and All locations shows "1 of 2 published". A failed read hides the chips.
- **Manager: hours against target.** Under "56h assigned this week", a 4px meter reads "12 of 30h target", or "12 of 40h limit" without a target. It turns orange with "Over 40h limit" when hours pass the maximum.
  - The meter counts hours across all locations, using targets from `listEmployeeHourTargets`. A failed read hides it.
- **Manager: shift chips.** Six position tints, each a left bar and a wash, follow the workspace's position order: the first position gets the brand teal, then the other five in turn. A stable name hash covers positions outside the catalog. The position name is always printed, so colour is never the only cue. Drafts are white with a dashed border.
- **Manager: name column.** It stays in place while the week scrolls sideways (601px and up).
- **Manager: print.** "Print schedule" in the schedule's More menu prints a one-page landscape week. A title line gives the workspace, week, location and time zone. Navigation, controls, banners and empty cells are hidden, and tints print.
- **Deferred:**
  - Open shifts and conflicts inside the manager grid need an unassigned-shift and conflict source in the roster.
  - The phone toolbar consolidation moves to U8 (desktop finder and tables).

#### U4: manager Inbox (2026-10-16)

- **`/app/inbox`** (`src/app/app/inbox/page.tsx`, `src/components/manager-inbox.tsx`) is the manager's one place for what needs a decision. Employees are sent to the Requests overview.
  - It reads through the existing authority-checked action center, now shared as the `useActionCenter()` hook with Home Tasks. It pauses offline and in background tabs, and never keeps stale items.
  - **Order** (`src/lib/action-center/inbox.ts`): "Needs attention now" (urgent), then "To review" (corrections, attendance, coverage, hours, missing setup, timecards, acknowledgements), then "Requests" (time off, shift requests, unable-to-work).
  - **Filters:** All · To review · Requests, each with a count, plus "Updated 10:30 AM · Refresh".
  - Urgent rows carry a 4px coral left bar.
  - **Grouping:** three or more items of one kind at one location collapse into a single expandable card, for example "Coverage gap at Main Office · 14". One source can't bury the rest, and time-off rows always stay separate.
  - "Inbox clear", with the all-caught-up illustration, appears only for a ready, empty observation; loading, offline and lost-access states say so.
- **Deciding time off in place:** a time-off row carries the Time off page's own Approve and Decline buttons, posting the same `reviewTimeOffAction`.
  - **Swipe** (`src/components/swipe-row.tsx`): on phones, swipe right to approve or left to decline. The backdrop (teal or coral) says what releasing will do, and the swipe commits only past half the row by pressing that row's visible button. A short swipe snaps back, and vertical drags scroll the page.
  - **Confirmation:** the row shows "Approving…" until the server confirms. After a decision, the existing action still lands on the Time off page with "The request was reviewed."; returning to the Inbox needs a small server-action change awaiting Jose's approval.
  - **Swaps and unable-to-work requests** link to their review page, because their approval needs revision checks the action center doesn't carry.
- **Navigation:** the manager phone tab is now Inbox, lit for the Inbox and for Time off, Shift requests and Availability. The sidebar lists Inbox under Home. Home Tasks gains "Open inbox ›".
- **Deferred:**
  - Today tiles (Scheduled, Clocked in, Late) need published-only counts and late clock-ins, so they move to B4 with the missed-punch reader.
  - An Inbox tab badge needs a count on every page.
  - Per-device snooze, the Upcoming rail and the owner setup checklist come later.

#### U5: plain language (2026-10-16)

The visible text of every page, for owner, employee and both payroll roles, was collected from the fictional-data runtime: 1,064 lines, with disclosures opened. It was scanned for audit terms, ISO dates, 24-hour times and Title Case. 54 strings were rewritten across attendance, timecards, My time, Home, notifications, updates, payroll export, the payroll backlog, reports, Clocker recovery and devices, scheduling rules, workspace settings and task titles.
- The rules and examples live in `docs/design/voice.md`, under "Plain language over audit language".
- **Coverage-gap details:** "Mon, Oct 12 · 8:00 AM–4:00 PM", with "all day" and "midnight" where they apply. Ids, links and the stored `dateTime` keep their ISO values.
- **Reports:** readable periods ("Sep 28 – Oct 4, 2026"), "3 of 4 coverage requests filled", schedule changes and dates instead of revisions and ISO values. The "Report definitions" disclosure and the CSV keep their exact technical wording.
- **Timecard headers:** no revision number. Each card's history still lists every revision.
- **Payroll revisions** stay visible, because each approval belongs to one exact revision.
- **Tests and scripts** that pinned the old text change in the same commit:
  - `phase-d-attendance-ui-qa.mjs`: "Nothing to review"
  - `phase-d-browser-qa.mjs`: the partial-publication notice
  - the related unit tests
- **Script-pinned text kept unchanged:** "Some Home sections could not be fully checked. Counts show known items.", "Loading Home…", "Refresh recorded time", "Clocked In", "Approval recorded", and "I reviewed revision".
- **Not yet covered:** the payroll export's population manifest wording and the Clocker kiosk (U9) keep their current text. Spanish comes with B5.

#### U6: pay (2026-10-16)

- **Payroll stepper** (`src/components/payroll/payroll-stepper.tsx`) sits at the top of each run's review and reads Hours → Amounts → Review → Approve → Publish.
  - Every state comes from the run itself:
    - Hours waits on open timecards (`TIME_NOT_FINALIZED`).
    - Amounts waits on a provider import.
    - Review is blocked by other exceptions; correction notes don't block.
    - Approve waits on approval.
    - Publish waits until every employee statement is published.
  - The first unfinished step is marked current and carries `aria-current="step"`. Each step's spoken label includes its state and hint, and a hint line under the stepper says what to do now: "Hours: 2 timecards to finalize", "Publish: Statements are being prepared", "Publish: 3 statements to publish".
  - **Colour states:** done steps are teal with a check, the current step is ringed in teal, and blocked steps are ringed in orange.
  - Approval still shows "Approval recorded" and the exact revision.
- **Payday moment** (`PaydayMoment` in `my-pay.tsx`): the newest published statement leads My pay, with the payday illustration, "Latest statement", "Payday Fri, Oct 16", the period, "From your payroll provider" and its document link. Older statements follow under "Earlier statements".
  - Statements carry no amounts, so the moment shows no figures. A pay breakdown bar needs amounts in the statements response, which is a backend change for later approval.

#### U7: delight (2026-10-16)

- **Gate** (`src/lib/celebrations.ts`, table-tested): a moment plays only when it is on the allow-list, the server has already confirmed it, it isn't in an excluded area (payroll actions, the Clocker, errors, loading), it has an occurrence key, it hasn't been seen on this device, and nothing else celebrated this session.
  - A second moment refused for the session is marked seen, so an old approval never celebrates later.
  - If storage is blocked, the gate falls back to once per page.
- **Moment** (`src/components/celebration.tsx`): twelve particles on fixed angles in teal, masthead, gold and mint, bursting from the confirmed element in 560ms using only transform and opacity. It is hidden from assistive tech, because the surrounding text already carries the meaning.
  - Nothing renders, and the session isn't used, under reduced motion. It is never a modal and never moves money.
- **Wired, all server-confirmed:**

  | Moment | Plays when |
  |---|---|
  | Schedule confirmed | the "You're up to date" review card appears (keyed by week and confirmed revision) |
  | Schedule published | the manager's published panel shows |
  | Time off approved, swap/coverage approved | the employee's Home update arrives (the server writes these labels from the request status) |
  | Inbox clear | the Inbox is ready, empty and not limited |
  | Payday | the newest published statement on My pay is shown |

- **Not celebrated:** payroll approval and publishing by the person doing them, declines, lateness, streaks and amounts.
- **Waiting on data:** first published shift, first full week, everyone acknowledged and work anniversaries.
- **Per-device memory:** another device opening an already-confirmed week sees the moment once.

#### U8: finder, tables and Insights (2026-10-16)

- **⌘K / Ctrl+K finder** (`src/components/command-finder.tsx`, `src/lib/finder.ts`) for owners and managers: Actions (add a shift, add an employee, send an update), the pages the role can open, people and locations.
  - **Results:** an empty query shows actions and pages only, so opening the finder never lists the whole team. Matches rank by label start, then word start, then contains, then keywords. People link to their record; locations link to their schedule.
  - **Interaction:** a native modal dialog with a combobox and listbox (`aria-activedescendant`). Arrow keys move, Enter opens, Esc closes, and focus returns to where it was. There is no open animation, since it's a frequent keyboard tool. A "Search ⌘K" button (44px tall) sits in the desktop top bar (Ctrl K on other systems). Typed Employees searches replace the history entry, so Back returns to the page before Employees.
- **New read-only route, for review:** `GET /api/manager/finder` follows the clock-monitor pattern:
  - rejects cross-site requests and requires an `X-Nevora-Finder: 1` header
  - allows only owner or manager sessions
  - sends `no-store, private` headers
  - returns only active people (id, name, role label) and active locations (id, name), never phone, email or Clocker keys
  - reports a failure as unavailable, never as an empty list

  It writes nothing.
- **Employees** filter as you type (after 300ms) and as soon as a select changes. Typed queries replace the history entry, and the caret stays put while results update. "Apply filters" stays. On desktop, the table's column headers stay visible while the list scrolls.
- **Tables on phones:** a scan of every table at 390px found both (Employees, Reports) already stacking as cards with no sideways scroll, so nothing changed.
- **Insights:** Reports is now called Insights (same URL). An "At a glance" strip leads with six answers taken only from the loaded report: hours worked, scheduled vs worked, clock-in notes, time off and callouts, coverage filled, and timecards to finish.
  - Each card jumps to its detailed section; the tables, CSV and print stay as they were.
  - **Incomplete sources:** the cards read "Not available" or "Incomplete" rather than a number.
  - **Status headings** read "Insights unavailable…", updated in the QA script too.
- **Deferred:**
  - Sortable desktop headers, which need a sort parameter in the employee directory.
  - Compact density.
  - Payroll cost on Insights, which needs payroll totals in the report.
  - On phones, "At a glance" sits below the period controls. Moving it first means restructuring the report's tested lifetime and state handling.

#### U9: Clocker kiosk (2026-10-16)

> **Teal tokens superseded (October 20, 2026)**: the Clocker uses the Signature deep palette (SIGNATURE-SPEC.md). The bilingual-label and script-safety rules still hold.

- **Teal:** the kiosk defines its own teal tokens (`clocker-shell.module.css`), because it runs outside the portal shell.
  - Accent `#077572`, hover `#055C5A`, focus and icons `#07605F`, wash `#E7F3F2`, with white text on teal.
  - It also redefines `--design-primary`, which the root `typeface-theme.css` still sets to the old orange.
  - Hover keeps white text: the portal-wide hover rule in `typeface-theme.css` pairs `--design-accent` with dark ink, which reads 2.27:1 on the dark teal, so the kiosk overrides the colour (fixed in U10).
  - On phones it overrides the legacy blue tokens it inherited from `mobile-workforce.css` (masthead `#1C4A47`).
  - Main buttons are at least 56px tall.
- **Bilingual labels** (`src/components/clocker-language.tsx`): a Puerto Rico Spanish second line sits beside the unchanged English for:
  - actions: Marcar entrada, Iniciar descanso, Terminar descanso, Marcar salida, Confirmar salida, Seguir trabajando, Listo, Continuar
  - statuses: En turno, En descanso, Fuera de turno
  - receipts: Entrada registrada, Salida registrada and the break receipts
  - the PIN title: Ingresa tu PIN

  How it stays script-safe:
  - Buttons keep an exact English `aria-label`, so every name the phase-c scripts press is unchanged. Inside buttons, the Spanish line is hidden from assistive tech.
  - English titles and statuses keep their own elements, and the Spanish is a separate `lang="es"` line that screen readers announce in Spanish.
  - Personal greetings ("Hi, Avery."), legal text and payroll text stay English.
- **Language memory:** an "ES Spanish labels on/off" toggle on the PIN screen is remembered per tablet (`localStorage`, on by default).
- **Verified on fictional data:**
  - The same steps the phase-c scripts use: set a PIN, enroll a tablet, verify with "Number n" and "Continue", "Clock In", the "Clock In Recorded" heading, then "Clock Out", "Confirm Clock Out" and "Clock Out Recorded". This ran at 1024px and 390px, with axe clean once entrance animations settle.
  - The kiosk needs development mode for local http, because production requires an https Clocker origin.
- **Not run:** the seven phase-c scripts themselves need a disposable `FUEL_TEST_DATABASE_URL`. They are also already stale: they fill "New Clocker PIN", while the PIN form has read "New PIN" since commit e8ea9f5.
- **Deferred:** the optional company logo in the kiosk header waits for B1 (brand tier).

#### U10: tokens and cascade (2026-10-16)

- **Baselines first:** a computed-style snapshot of every element on 96 page views (owner, employee, both payroll roles and sign-in, at 1440px and 390px). It covers 38 properties per element: colour, fonts, spacing, borders, layout and size. Full-page screenshots mask times, countdowns and hours meters.
  - Two snapshots of the same build match exactly. Two builds of the same code differ only by timestamp widths and random device ids, which became the noise baseline.
- **`@layer` migration: tried, measured and reverted.** Wrapping the legacy files (`globals.css`, `typeface-theme.css`, `mobile-workforce.css`, `employee-mobile-corporate.css`, `portal-design-system.css`, `portal-refinement.css`) in `@layer legacy` changed 18,033 computed styles on 94 of 96 pages.
  - Why: the approved look depends on legacy rules out-ranking newer component CSS. For example, employee Home's heading renders at weight 500 because a legacy rule beats its module's 600. In the lowest layer, the dormant component declarations take over.
  - `globals.css` also carries 165 `!important` declarations, which would invert against every unlayered `!important`.
  - **Recommendation:** retire legacy CSS page by page, moving the rules each page really uses into its own stylesheet and deleting the rest. Layering then becomes a near-zero-diff step. B1 doesn't need layers, because company tokens are injected inline on `.app-shell`.
- **Legacy aliases kept as the bridge:** all 38 (`--design-*`, `--nevora-*`, `--nuvora-*`, …) are still referenced, some hundreds of times, and they route legacy rules through the `--g-*` tokens. Removing them would mean rewriting legacy CSS for no visible gain.
- **Brand hexes routed through tokens:** 60 literal teal values in 17 page stylesheets (mostly page-local aliases such as `--design-primary: #077572`) became `var(--g-accent, #077572)`, and likewise for hover, strong, wash and masthead. The kiosk keeps its own locally defined teal.
  - **Zero diff:** the snapshot matches the noise baseline exactly.
  - **Brand flows through:** overriding `--g-accent` on `.app-shell`, as B1 will, recolours every teal element on Add employee, Positions, Workspace and Payroll exports.

#### Owed testing: zoom, iOS Safari and screen-reader structure (2026-10-16)

- **200% zoom and 400% reflow** (Playwright, emulated the way browser zoom lays out: 1440 and 1280 screens at 200% are 720 and 640 CSS px wide at 2x density, and 400% is 320 by 256). 81 views across owner, employee and both payroll roles.
  - No page-level horizontal scroll, no clipped text and no control covered at rest, before or after the fixes.
  - **Fixed, focus hidden by the sticky chrome (WCAG 2.4.11):** on 55 of 81 views, tabbing to a control near the bottom left it behind the tab bar, and wrapping back to the top left it under the sticky header. `scroll-padding-block` on the page now keeps focus and in-page jumps clear of both (`portal-gusto.css`).
  - **Fixed, chrome too tall on short screens (WCAG 1.4.10):** at 400% the header and tab bar covered 53–57% of the screen. On screens 500px tall or less (zoom, phones in landscape) the header now scrolls away and only the tab bar stays, so the chrome covers 26–27%.
- **iOS Safari** (iPhone 17 Pro Max simulator, iOS 26.5, fictional data, dev-mode runtime because production's `Secure` cookie is dropped by WebKit on local http):
  - Checked: sign-in, employee Home, Schedule, Requests, My time, Profile, the More sheet, sign-out, the manager Inbox and a partial swipe on a time-off row. The swipe followed the finger, showed the Approve backdrop and snapped back without approving anything.
  - Safe areas, the masthead under the status bar and the floating Safari toolbar all render correctly.
  - **Fixed, the Home More sheet:** Home sits outside the `data-mobile-workforce` attribute, so its More sheet kept an older floating panel and both roles' menus had no "Close actions" button. They now match every other page (0 computed-style differences in WebKit and Chromium).
  - **Fixed, the section tab strip:** a legacy phone rule capped it at 100% inside its negative margins, so the hairline stopped 32px short on the right. It now runs edge to edge.
  - **Fixed, wording:** the My time heading no longer becomes "My Time" (a legacy `text-transform: capitalize`), and the phone footer and Record details say "Updated" rather than "Checked".
- **Screen-reader structure** (WebKit accessibility tree, the source VoiceOver reads; employee, payroll employee and manager on 8 key screens): one h1 per page, no skipped heading levels, no unnamed controls, every navigation landmark named, live regions present, `lang="en"`.
  - **Not run: VoiceOver itself.** It can't be driven on this Mac without enabling AppleScript control of VoiceOver, a system security setting, and the iOS Simulator has no VoiceOver. A tree review is not screen-reader coverage.
  - **VoiceOver script for Jose** (Safari on iPhone, or Safari with ⌘F5 on the Mac):
    1. Sign in as the fictional employee. On Home, swipe right through the page. The greeting, next-shift card and countdown should read once (the countdown isn't announced every minute), then Quick actions.
    2. Open the rotor and choose Headings: one "Home" heading, then section headings in order.
    3. Tab bar: each tab reads its name and "selected" on the current one. Open More, check that "Close actions" is announced and that a two-finger scrub (Z gesture) closes the sheet.
    4. Requests: the section tabs read as links, with the current one marked.
    5. Sign in as the fictional manager. In Inbox, Requests, focus a time-off row: Approve and Decline are reachable as buttons without swiping.
    6. On the kiosk PIN screen, the English label is read first, then the Spanish line in a Spanish voice.
- **Still owed:** a physical iPhone, and the VoiceOver script above.

#### B1: brand tier (2026-10-16)

- **What a company can change:** one brand colour and one logo, set by the Owner at Settings › Branding (`/app/settings/branding`).
  - Everything else in tier 0 stays locked: layout, navigation, type, spacing, the red, amber and green status colours, accessibility floors, legal and payroll copy, the NEVORA wordmark, and the Clocker's English labels.
- **One seed, a derived ladder** (`src/lib/workspace-presentation/derive.ts`, OKLCH, algorithm 1). The seed becomes ten tokens: accent, hover, strong, wash, line, tint, select, pressed, masthead and masthead ink.
  - NEVORA teal (#077572) returns the hand-tuned values exactly, and with no brand saved nothing is injected.
  - **Floors:**
    - White text on buttons is at least 5:1 for the accent and 4.5:1 for hover.
    - Links are at least 4.5:1 on white, on the wash, and on a 12% mix of the accent (teal reaches 4.65 there).
    - Selected text on its tint is at least 4.5:1.
    - White on the header is at least 7:1, and secondary header text at least 4.5:1.
    - Focus rings are at least 3:1 on white and on grey panels.
  - **Automatic adjustments, each explained in the editor in plain words:**
    - A grey seed (chroma under 0.03) falls back to teal.
    - A hue within 10° of an alert colour is moved to the nearest clear hue.
    - The accent is darkened until the floors hold.
    - A very dark seed is lightened to lightness 0.36, so buttons stay distinct from the header.
  - Tests check 2,000 random seeds plus edge colours against every floor.
- **Injection:** the layout sets only known `--g-*` keys inline on `.app-shell`. Values must be strict hex, and only a complete set is applied.
  - Five light tints that were hard-coded (#C9E0DE, #F3F9F8, #CDE7E5, #D3EAE8, #CFE3E1) now have tokens (`--g-accent-line`, `--g-accent-tint`, `--g-accent-select`, `--g-accent-pressed`, `--g-masthead-ink`). Their 23 uses route through them.
  - The browser theme colour and the manifest's `theme_color` follow the masthead.
  - The kiosk maps the brand onto its own four teal variables.
  - Reads never break a page: a missing table or bad row renders teal.
- **Logo:** PNG or WebP only, identified from the bytes; SVG is refused.
  - Limits: up to 256 KB, 32–2048 px a side, at most 4:1.
  - It shows in a white chip beside the unchanged wordmark: in the sidebar on desktop, in the header on phones, and in the Clocker header.
  - It is served from `/api/workspace-presentation/logo/[id]` with `nosniff`, `default-src 'none'; sandbox` and immutable caching. The route needs no sign-in, because a logo is public branding and ids are random UUIDs.
- **Storage** (`db/migrations/0031_workspace_presentation.sql`, following the 0025 pattern):
  - Immutable revisions: operation id, command hash, previous settings, changed keys.
  - Immutable logo assets.
  - Two Owner-only functions under an advisory lock, with idempotent replay and a revision check. A logo must belong to the workspace.
  - The server re-derives every colour and stores the seed, algorithm and snapshot.
- **Editor** (`src/components/brand-editor.tsx`):
  - Eight suggested colours, none of which need adjusting.
  - A colour picker and a hex field with inline validation.
  - Explanations of any adjustment, and a ten-row readability table.
  - Phone, desktop and Clocker previews running the same derivation.
  - Logo upload, replace and remove; reset to teal; and recent changes.
  - It retries an unconfirmed save with the same operation id, and a stale editor gets a conflict instead of overwriting.
- **Verified on fictional data:**
  - 20 SQL checks covering Owner-only access, replay, conflicts, immutability, SVG refusal and logo ownership.
  - 23 browser flows.
  - The 156-check sweep with the default brand, with an olive brand (yellow seed) and with a rose-red brand.
  - The kiosk flow with a violet brand and logo, and again after reset.
  - Zero colour, font or spacing difference from the U10 baseline with no brand.
  - Contrast failures found and fixed on the way: with an olive brand, seven components used the accent as text on its tints at 4.3–4.49:1. That is how the tint floor came about, and Ocean moved from #2563EB to #1D4ED8.
- **Test harness fix:** with Playwright's `isMobile`, Chromium widens the layout viewport to fit oversized content, so `scrollWidth - innerWidth` stays 0. The sweep and flows now measure against the configured width. Rerunning found no hidden overflow on earlier pages; the branding page's swatch row was the only case, and it is fixed.
- **Deferred:**
  - Separate light, dark and square-mark logos (one logo in a white chip works on every surface for now).
  - Branding on the sign-in page.
  - Cleanup of unused logo assets.
  - Words and modules (B2).
- **Before release:** apply migration 0031 to existing databases. New installs get it through `scripts/company-setup.ts`.

#### B2: words and modules (2026-10-16)

- **Where:** Settings › Features & words (`/app/settings/features`), Owner only. Branding stays about looks.
- **Words:** five fixed presets rather than free text, each with reviewed English and Puerto Rico Spanish slots: Standard, Retail, Restaurant, Field services and Care (`src/lib/workspace-presentation/words.ts`).
  - The slots are person, people, location and locations.
  - **Applied to:** the menu label for the people page, the people and locations page titles and their Add buttons, the settings hub rows, and the ⌘K "Add …" action.
  - Full sentences keep generic wording until strings move into dictionaries in B5, which will use these slots.
  - Standard reproduces today's wording exactly.
- **Modules** (`src/lib/workspace-presentation/modules.ts`): Time off, Shift swaps and cover, Company updates, Pay statements (only when payroll is on), and Breaks on the Clocker.
  - Kudos is left out because it doesn't exist yet.
  - Each module explains what changes while it's off. Turning a module off deletes nothing.
- **A module that is off disappears everywhere:**
  - sidebar, phone tabs (Pay becomes Hours), section tabs, the ⌘K finder and the settings hub;
  - employee Home quick actions and its time-off, swap and update sources (reported complete and empty, so no "unavailable" warnings);
  - manager Inbox and Home request counts;
  - the Requests overview (Availability only if both request modules are off);
  - on Schedule, the Open shifts view, per-shift swap and "Unable to work" options, and footer links.
- **And it is refused on the server:**
  - nine pages show a calm "… is turned off" page; Owners get a link to turn it back on;
  - time-off and shift-request server actions;
  - all updates API routes (404 `module_off`);
  - employee statement and statement-document APIs;
  - on the Clocker, no break types are offered (the kiosk says "Breaks aren't recorded on the Clocker here." instead of the setup warning) and START_BREAK is refused. A break already started can always end.
- **Nothing is stranded:** time off can't be turned off while a request waits for a decision, and shift swaps can't be turned off while a swap, cover or callout request is open.
  - The editor locks the switch and says why. The save function re-checks inside the same locked transaction.
- **Storage:** the same immutable revision chain as B1.
  - Each save carries one section (`brand`, `words` or `modules`) and the service merges it onto the latest settings, so saving one never overwrites another.
  - Migration 0032 replaces the save function to validate presets and module ids, record changed keys across all sections, and run the in-flight checks.
  - Each database holds one workspace (`workspaces.singleton`), so the request tables carry no workspace column; the first draft of 0032 assumed one and the runtime check caught it.
- **Verified on fictional data:**
  - 12 SQL checks: validation, changed keys, both busy refusals (a real pending request and a probe callout), replay of an already-off module, B1 checks, and rollback.
  - 30 browser flows covering words, locks, three modules off, deciding the request then turning off time off and swaps, every surface listed above, and a full reset.
  - The sweep with every module off (all 156 checks pass, including every turned-off page), and the default sweep (156/156).
  - Kiosk: breaks turned off mid-break, End Break works, no new break, calm note, back on restores Start Break; plus the U9 kiosk flow.
  - B1, U1, U2, U4 and U8 flows.
- **Not tested at runtime:** the server refusing a forced START_BREAK from a stale tablet (the kiosk never offers it once breaks are off). A real screen-reader pass of the switches.
- **Before release:** apply migrations 0031 and 0032 to existing databases.

#### B4: Today accuracy and missed punches (2026-10-16)

- **Reader:** `src/lib/data/today.server.ts` and a pure projection, `src/lib/today/project.ts`, behind `GET /api/manager/today`.
  - The route is read-only, for Owners and managers, and needs the `X-Nevora-Today` header. Responses are private and uncached.
  - One SQL snapshot compares today's published shifts with the punches actually recorded.
  - Published shifts come from the latest publication revision of each week, so they match what employees were shown. Approved callouts are left out, and yesterday's overnight shifts count only while still running.
- **Matching:** a punch belongs to a shift when it is the same person at the same place and overlaps the shift. A clock-in up to 90 minutes early is allowed. Nothing is inferred. *(Superseded for display by "Product decisions, Dec 2, 2026".)*
- **States, worded factually:**
  - Starts later, and Starting now (the first 5 minutes).
  - Started, not clocked in (more than 5 minutes after start, no punch).
  - No punches recorded (the shift ended with nothing).
  - Clocked in, On break and Finished.
  - Separately, a shift counts as late when its first clock-in is a minute or more after the start.
  - The words "no-show" and "absent" are never used; a test enforces it.
- **Manager Home tiles** (above Tasks; two by two on phones): Scheduled today, Clocked in now (everyone on the clock, scheduled or not), Clocked in after start, and Started, not clocked in.
  - The last tile gets the coral bar when it is above zero and links to the Inbox.
  - A note reads "Published shifts only · Updated <time>". If the read fails, the tiles say so and offer Try again; they never show zeros.
- **Inbox: Missed punches** at the top, listing started-not-clocked-in shifts first, then shifts with no punches.
  - Rows link to Contact (the employee profile) or Review timecard. On a calm day the panel is hidden.
- **Refresh:** the shared private snapshot controller polls every 30 seconds while the page is visible and online, and the snapshot expires after 60 seconds.
- **Home preview:** `/ui-preview/home` shows fictional tile numbers and never calls the API.
- **Verified on fictional data:**
  - The API shift list matches an independent SQL count of today's published shifts.
  - The counts agree with the list, and the tiles show the API numbers.
  - An early clock-in finishes a shift and clears it from missed punches; a clock-in 30 minutes late counts as after start.
  - The Inbox panel shows exactly the missed list.
  - An employee is refused (403), and so is a read without the marker header.
  - axe and overflow pass on Home and Inbox at 1440 and 390, and owner zoom (45 views) passes.
  - The 156-check sweep passes, as do U1, U2, U4 and U8.
- **Found and fixed:** on phones the Home grid has no named areas, so a `grid-area: today` placed the tiles in a 122px implicit column. The area is now set only where the grid names it.
- **Not covered:** a live shift in progress during testing (the states are unit-tested at their boundaries instead), and location-scoped managers, who see the whole workspace as the clock monitor already does.

#### B3: Open-shift eligibility reasons (2026-10-16)

- **What it does:** an open shift the claim rules refuse is no longer shown as claimable or with a generic notice. It sits in a collapsed "Shifts you can’t pick up" list under the claimable ones, with the reasons named in plain words. This appears on the employee Schedule › Open shifts view and on Requests › Shift requests › Available shifts.
- **The rules don't change.** The existing claim check, `readShiftChangeAvailability` (ACCEPT), decides as before. It now also returns the rules that refused the claim (`reasons`) and the kind of refusal (`refusal`: rules, review, stale or other). Both fields are additive; older callers read `allowed` and `notice` as before.
- **Mapping** (`src/lib/shift-changes/eligibility-reasons.ts`): only codes that block a claim become reasons. Warnings (target hours, availability not submitted, projected overtime review) never do. Each reason appears once, in a fixed order:
  - You have approved time off then
  - You already work during this time
  - You already have a shift that day
  - It’s outside your availability
  - It would go over your weekly hours limit / the daily hours limit
  - Not enough rest between your shifts
  - It’s longer than the shift length limit
  - The required break doesn’t fit
  - It needs a position / role you’re not set up for
  - You’re not set up to work at this location
  - It needs a qualified shift lead
  - It would leave required coverage short
  - Your manager needs to confirm some rules (rules the company hasn't set up yet; always listed last)
- **A blocking rule is always named,** even when other rules still need the Owner's review. Before B3, the fictional lead saw only "Needs Owner rule review" although availability also blocked the claim, so reviewing the rules would not have made the shift claimable.
- **Refusals without a named rule** say what is known: the shift just changed, or it doesn't fit the current rules. A failed check stays where it was before (listed, re-checked by the marketplace, and checked again on submit), rather than being guessed into either list.
- **Design** (`src/components/blocked-open-shifts.tsx`): a native `<details>`, collapsed by default, with a 52px summary, a neutral count chip and a caret that turns in 160ms (no turn under reduced motion). Each row has a grey date chip, time and place, and the reasons as a short list. There's no claim action. When any reason is availability, the list ends with "Update your availability ›". The Open shifts badge counts only claimable shifts. When every open shift is refused, the view reads "No open shifts fit your schedule right now" instead of the empty state.
- **Verified on fictional data** (owned runtime, offers made through the Exchange page):
  - As found, the lead is refused both shifts, with availability named first and the Owner review last.
  - After the fictional Owner reviews the lead's rules (on the employee page) and the lead gets fictional availability, both shifts are claimable.
  - Fictional approved time off on one date collapses that shift with "You have approved time off then", and the badge drops to 1. Removing the time off restores it.
  - The remaining shift claims through the unchanged flow.
  - Enter on the summary opens it and keeps focus there, with a visible ring.
  - axe, overflow and 44px targets pass at 320, 390 and 1440. Reduced motion is honoured, and there are no client errors.
  - The 156-check sweep passes, as do the U3 flows. Unit tests cover the mapping and the rendering.
- **Not covered:** the reasons for swaps (B3 covers open shifts only); the manager's approval screen, which keeps its own notices; and real shift-lead, coverage-gap and rest-rule refusals in the browser. Those are unit-tested through the mapping only.

#### D1: Desktop shell and page grid (2026-10-16)

- **One left edge.** Every page starts at the same position for every role: 276px at 1440. Before this, page wrappers capped themselves at anywhere from 880 to 1280px and some were centred, so the left edge moved between 272 and 402px from page to page.
  - Rules live in `src/app/app/portal-desktop.css` (desktop widths only).
  - Each page's root wrapper is left-aligned and uses one of two measures:
    - **Wide (1,440px):** Home, Inbox, schedules, employees, timecards, Insights and lists.
    - **Reading (1,120px):** settings hub, Branding, payroll steps, Updates and Profile.
  - The employee frame's extra 18px margin is gone, so employees and managers share the edge.
  - Section tabs match the measure of the page under them.
- **Page header.** Title, one-line description, actions on the right.
  - The icon tiles beside the Payroll and Insights titles are hidden on desktop. The markup stays because a QA script reads the payroll mark.
  - The Inbox title now comes first, with Missed punches under the header (`InboxSurface` `lead` slot).
- **Top bar.** It shows where you are: workspace › section › page (for example, "Northside QA Workforce › Time & Pay › Timecards").
  - On a deeper page, the page step links back to its section.
  - It's desktop only; phones keep their own header.
- **Sidebar.**
  - Rows are 36px for mouse and trackpad (phones keep 44px), and group spacing is tighter. The Owner's 16 items now fit at 1440×900 without scrolling.
  - The Workspace group (Settings, Scheduling rules) is pinned at the bottom of the list, so on shorter screens (1280×800) Settings stays visible while the rest scrolls.
  - The page you're on scrolls into view.
  - The old 34px drop shadow, which left a grey band over the page, is replaced by the hairline border alone.
  - Groups don't collapse: once the list fits, collapsing would only add clicks.
- **Kept from the plan as it was:** section tabs stay above the page title as a section bar on every page that has them. Moving them under the title would need each page's header markup changed.

#### D2: Dense lists on desktop (2026-10-16)

- **Timecards (managers): one row per person.**
  - Columns: select, employee, status, recorded, breaks, attention (first issue and "+N more"), and actions (Approve timecard, Finalize period).
  - Entries, issues, corrections, reopening and revision history open under each row's Details.
  - The period picker is a toolbar, the overview is a stat strip, and selected-timecard review is a slim bar.
  - A new "Select all eligible timecards" checkbox selects up to 100 eligible cards through the same batch rules.
  - Unavailable actions recede (outlined grey) instead of a faded teal button on every row.
  - Button names, checkbox names, `#timecard-<id>` anchors and the batch flow are unchanged. The employee timecard view is untouched.
  - Fictional 10-person period: page height went from 6,692 to 1,486px.
- **Employees.** Rows went from 96 to about 60px and column labels from 11 to 13px. The whole row opens the profile (a stretched link); the "View profile" link is still the keyboard and screen-reader target, and the row shows its focus.
- **Home tasks and Inbox groups** read as lists: one bordered container with hairline rows, and a coloured edge only on urgent work. Inbox group counts and arrows sit at the right edge.
- **Targets stay at least 44px** (row buttons, Details, the top-bar links). On phones the Timecards rows stack into compact cards with buttons side by side.
- **Verified on fictional data (production build):**
  - Same left edge on 16 manager and 9 employee pages.
  - Trail content and links; Settings visible at 1440×900 and 1280×800.
  - At 1920, wide pages stop at 1,440px and reading pages at 1,120px.
  - Inbox order; Timecards rows match the overview count and Details opens; Employees row click opens the profile.
  - axe, overflow, targets and client errors pass at 1440 and 390.
  - The 156-check sweep passes, as do U1, U4, U8, B3 and B4. Unit tests: 7,181 passed; the 17 tenancy and phase-E failures were load timeouts and all 217 pass when run alone.
- **Next (not done):**
  - D3 Home hierarchy: task titles name their location, and the tiles become a stat strip.
  - D4 component consistency: one segmented control (the Inbox's black "All" pill), one button size and radius, teal for actions only.
  - D5 employee desktop.
  - D6 craft pass.

#### D3: Home hierarchy and a shorter desktop sidebar (2026-10-16)

- **Sidebar (desktop only).** The Owner's list goes from 16 entries to 10: Home, Inbox, Schedule, Employees, Requests, Updates, Timecards, Payroll, Insights, Settings.
  - **Where the removed entries live now** (`sidebarNavigation` and `sidebarActiveHref` in `src/lib/navigation.ts`). Each is one step away and lights its holder in the sidebar:
    - Availability and Shift requests: the Requests tab row (the "Time off" entry is now "Requests").
    - Payroll export: the Time exports tab on Timecards.
    - Templates: the Schedule page.
    - Scheduling rules: the Settings hub.
    - My pay: "Your pay statements" in the account menu.
  - An entry stays when the place that would hold it is missing. Managers have no Settings, so they keep Scheduling rules; with Time off switched off, Availability and Shift requests keep their own entries.
  - Employees lose Availability (in their Requests tabs) and Profile (in the account menu).
  - Phone tab bars, More menus and the ⌘K finder are unchanged.
- **Today strip.** The four tiles are one bordered strip with 24px figures. Zeros are muted grey; only a started-not-clocked-in count turns coral with a top edge. The "Published shifts only · Updated" note is the strip's footer.
- **Tasks.**
  - Each row leads with a word tag: Urgent or Coverage need (coral), Setup needed (amber), Review (grey). The category follows in plain text. Colour is never the only signal.
  - Coverage-gap groups name their location ("14 coverage gaps at Main Office").
  - Only urgent rows keep the coral edge.
  - "Show all N tasks" and "Open inbox" share one row.
- **Rail.**
  - Rail headings are 16px, so they read below the 20px Tasks heading.
  - With the Today strip on screen, an empty "Clocked in now" card is hidden, along with its grid row, because the strip already shows 0. The card still appears when someone is on the clock.
  - All six shortcuts stay, because the Clocker and Account recovery tools have no other desktop entry.
- **Employee Home (desktop).** Quick actions are one-line tiles (56px instead of 104px), which shortens the right column. Phones keep the larger two-row tiles.
- **Verified on fictional data (production build):**
  - The Owner's 10 entries and the active holder for each moved page.
  - Every removed entry is still reachable (tabs, the Schedule page, the Settings hub, the account menu link opening My pay); the manager keeps Scheduling rules; the phone More menu is unchanged.
  - The strip has muted zeros; coverage-gap headings name the location; only urgent rows carry the coral edge.
  - axe, overflow, targets and client errors pass on Home for both roles at 1440 and 390.
  - The 156-check sweep passes, as do U1, U4, U8, B3, B4 and the D1/D2 checks. Unit tests: 7,202 passed.
- **Left for the error pass:** the employee Home notices "Some Home sections could not be fully checked", "Schedule partial" and "Schedule reviews partial" are data-source states, not layout.

#### D4: Component consistency (2026-10-16)

- **One segmented control (desktop).**
  - A light pill track (`--g-inset`, 1px `#E6E7E9` edge) with 44px segments. The chosen segment is white with ink text at weight 600 and a soft shadow; the others are muted at 500.
  - Applied to: Inbox filters (were black), Locations filters (were black), Home task filters (were teal chips), the request and time-off tabs, Updates and Notifications filters, My shifts / Open shifts, Shift requests views, and the Branding preview switch.
  - The Schedule location switcher keeps its status chips, but the chosen location reads in ink instead of teal.
  - Count chips inside a chosen segment are neutral grey.
  - Deliberately left as they are:
    - The Schedule day picker, which is a date chooser.
    - The payroll period list and the Branding preview, which are list selection and preview content, not segmented controls.
- **One button size (desktop).** Primary and secondary buttons are 44px tall with 8px corners (`--g-control-radius`) and 14px labels. Stragglers brought in line:
  - Add employee (was 48px with 17px corners) and Apply filters.
  - Fill gaps only (22px corners).
  - Locations Search (11px).
  - Time export buttons (13px).
  - Request hub buttons (52px tall).
  - Availability buttons (45px).
  - The Inbox time-off Approve and Decline buttons (pills at 15px).
- **Teal for actions only (every width).** Status labels use the status ladder: grey for neutral or waiting, amber for something to review, green for done.
  - Payroll badges: Review required is amber, Waiting for amounts is grey, Approved stays green. A `data-status` attribute was added in `payroll-runs.tsx`.
  - Employee Home's "Required review" is amber.
  - The "0 requests" count and "Owner access" label are grey.
  - Employees directory initials are neutral grey, as in Gusto's directory.
  - Teal remains on buttons, links, the active sidebar item, the account avatar and focus rings.
- **Verified on fictional data (production build):**
  - The inventory script confirms a single selected style across 14 pages and no off-standard primary or secondary buttons.
  - axe passes on the 14 pages touched.
  - The 156-check sweep passes, as do U1, U4, U6, U8, B4 and the D1/D2 and D3 checks. Unit tests: 7,202 passed.
  - **Found and fixed:** the Inbox count chip kept white text from the old black pill and failed contrast on white (U4 axe).

#### D5: Employee desktop pass (2026-10-16)

- **My schedule (1100px and wider).**
  - The week list leads on the left. Its status sits in a 340px column beside it that stays in view while scrolling: "not published yet", Review this week's schedule with a full-width Confirm, and What changed.
  - Each day is one compact row: the time on the first line, then place · position. Days with a single shift went from about 117px to about 75px; the Today row is 94px.
  - Two plain wrappers (`my-schedule-body`, `my-schedule-side`) hold the layout. Below 1100px and on phones it stays one column, in the same order as before.
  - The two-column grid applies only when there is status to show; otherwise the week uses the full width.
- **Availability.** Day rows went from 88 to 60px, with the switch and hours next to the day name instead of across the page.
- **Profile (fix for D3).** After D3, Profile lit Home in the sidebar and the trail read "Home". Profile now lives only in the account menu: no sidebar entry lights up, and the trail names the page. The same fallback names My pay for Owners.
- **Time zones** read "Puerto Rico time" instead of "America/Puerto_Rico" on Profile and My time (`src/lib/time-zone-label.ts`).
- **Details:**
  - The empty-state icon is centred again; an older rule pinned it top-left.
  - "Review needed" on Updates reads amber, following the D4 status ladder.
  - The schedule Confirm button takes the D4 button shape.
- **Verified on fictional data (production build):**
  - Profile shows no lit entry, the trail and the friendly zone; My time has no raw identifier.
  - My schedule columns sit side by side at 1440 and in one column at 1024; days are compact.
  - Availability rows are 61px, the empty icon is centred, and the review tag is amber.
  - axe, overflow, targets and client errors pass on nine employee pages at 1440 and three at 390.
  - The 156-check sweep passes, as do U1, U2, U3, U4, U8, B3 and the D1–D4 checks. Unit tests: 7,202 passed; one phase-E process test timed out under load and passes alone.
- **Still open for the error pass:** employee Home's "Some Home sections could not be fully checked" and the two "partial" notices.

#### D6: Desktop craft pass (2026-10-17)

- **Focus.** A Tab sweep through 15 pages (both roles) found one gap: date fields on Timecards and Insights showed no ring, because the browser focuses their inner parts. They now take the ring through `:focus-within`, as do time fields.
- **Arrow keys in dense lists** (`src/lib/row-navigation.ts`, wired once in `AppShell`).
  - Up and Down move focus to the same control in the next or previous row of Employees, Timecards and Home tasks.
  - Lists opt in with `data-row-nav` (the value is the row selector).
  - Text fields keep their own arrows, modified keys are ignored, and nothing moves past the first or last row.
  - Covered in the real browser: the repo has no DOM environment for unit tests, and none was added.
- **One row hover** for mouse users on Home tasks and Inbox groups (`--g-inset`, 120ms, off under reduced motion), matching Employees and Timecards.
- **One calm empty state.** Every full-panel empty state has a 1px hairline border, 12px corners and 40px padding. The dashed "drop zone" edge is gone (Time off, open shifts, the shift board), and Shift requests lost its extra padding.
- **Time zones as places** on the manager Schedule ("Times in Puerto Rico.") and in the Insights period summary ("Puerto Rico time").
- **Insights date fields** are 220px wide instead of half the page each.
- **1920 check:** Home, Schedule, Insights and Timecards hold at 1,440px wide, left-aligned, with no overflow.
- **Verified on fictional data (production build):**
  - The D6 checks cover arrow keys in all three lists, text fields keeping their arrows, the date-field focus ring, place-name time zones, one empty-state shape and the row hover.
  - axe, overflow and client errors pass at 1440 and 1920.
  - The 156-check sweep passes, as do U1, U2, U3, U4, U8, B4 and the D1–D5 checks.
  - Unit tests: 7,198 passed. Five tenancy and phase-E tests timed out under load; all 217 in those files pass alone.

#### Error pass: data-state messages (2026-10-17)

- **Employee Home: a week that isn't fully published is a known state, not a failure.**
  - On fictional data, Home said "Some Home sections could not be fully checked" and listed "Schedule partial" and "Schedule reviews partial". Nothing had failed: one location simply hadn't published this week.
  - The schedule source already said `unpublished`. The acknowledgements source reported the same condition as `unknown_source` (the server's fallback reason).
  - The server now names it `unpublished` (`employee-home.server.ts`), a value the Home contract already allowed. The response shape and the overall `partial` state are unchanged.
  - The view treats `unpublished` as known (`isComplete` in `employee-home-reviewed.tsx`). The publication note in the Next shift card stays. The "could not be fully checked" notice, "known" counts and source rows now appear only when a source really failed or was cut short.
- **Fixes to B3 found in this pass:**
  - The plain-language claim reasons ("You already work during this time") applied to manager approvals too, where "you" would describe someone else. They now apply only to a person's own claim; approvals keep their earlier notices.
  - Employee Home decided "partial" by comparing the notice text "Needs Owner rule review". B3 changed when that text appears, so Home stopped flagging offers whose rules still need review. Home now reads the structured `refusal` and `reasons` fields, which restores the earlier behaviour.
  - Two database integration tests expected the availability result to be exactly `{allowed, notice}`; B3 added fields. They now check the fields they care about. They had not run in B3 because they need a database.
- **Plainer notices** (shift requests, both roles):
  - "Stale or expired. Review the current assignment." → "This shift changed. Reload to see the latest."
  - "Unavailable with the current consent, eligibility or policy." → "Not available under the current rules."
  - "Reload the current request revision." and "This request needs a fresh revision before responding." → "This request changed. Reload to see the latest."
  - "Current eligibility/review is unavailable. Reconnect and reload." → "We couldn't check this right now. Reload to try again."
  - "Stale or unverified. Reload the current assignment or ask management to review." → "This request changed or needs a manager's review. Reload, or ask your manager."
  - One manager test was updated to the new wording.
- **Left as they are on purpose:** payroll and payroll-export wording ("revision", "provider amounts", "population revision"). Payroll copy is locked as approved, and QA scripts press "Approve revision". "Needs Owner rule review" also stays: it's short and a manager test reads it.
- **Verified:**
  - Employee Home on fictional data: both sources report `unpublished`, the view state is ready, and the false notice and partial rows are gone while the publication note remains.
  - Unit tests: 7,205 passed.
  - The exchanges integration suite (14 files, 163 tests) passed on a throwaway database inside the preview's disposable cluster. The database was created and dropped by the tests; no other database was touched.
  - Browser: the 156-check sweep passes, as do U1, U2, U3, U4, U8, B3, B4 and the D1–D6 checks.
  - The B3 flow now runs with as many future shifts as the calendar allows. On Oct 17 only the Oct 18 shift could still be offered.

## Mobile Access form card — approved 2026-10-27

Applies to phones (under 768px) with mobile Access on, on four forms only: Sign in, Forgot password, New password and Set up your account (including their receipts, errors and invitation states). Welcome, Access Help, Support and every desktop or tablet layout are unchanged. Reference: Gusto Mobile sign-in. Mockup and build comparison: https://claude.ai/artifact/QK93PaFrKPPP5m7TtbetSQ. Styles: the "Access form card" block at the end of `src/components/mobile-access/mobile-access.css`; markup: `AccessCard` and `AccessOutside` in `src/components/mobile-access/chrome.tsx`.

- **Page:** soft white `#F7F6F3` (the Signature sheet), kept under an explicit Dark preference.
- **Header:** the wordmark is centred at 104px; the language switch sits at the right in a three-column grid, so large text never overlaps the two.
- **Card:** white, 16px radius, padding 24px 20px 20px, 1px ink edge at 6%, shadow `0 1px 2px rgba(16,24,22,.05), 0 10px 30px rgba(16,24,22,.08)`, 12px below the header.
- **Inside the card:** the title, fields, help for a field, the form's buttons and any error or notice. Below the card, centred, 8px apart and 28px down: "can't do this" help and quiet links. "Back to sign in" stays above the card.
- **Title:** centred, 24px, line height 1.25, tracking −0.025em; subtitle centred at 15px, at most 30 characters wide.
- **Fields:** the label sits inside a 3.5rem (56px) field at 0.75rem/560, ending in "…" rather than wrapping at very large text. Focus turns the label teal and shows the example text; an invalid field turns the label and border red.
- **Sign in:** "Forgot password?" sits under the password field inside the card; "Activate account" and "Where do I find my Employee ID?" sit below the card.
- **Kept:** teal actions, system type, 12px control radius, 44px targets, the blue focus ring, all copy, and no Face ID or "Remember me".

## Employee pay statement PDF, template v2 — approved 2026-11-02

Jose approved Option D ("premium, elegant and easy to understand") for the employee pay statement PDF. Comparison with today's statement, Options A to C, the approved mock and the build: https://claude.ai/artifact/StytrrWLznmmQnHMakfmba. Code: `renderStatementV2` in `src/lib/payroll/native/paystub-document.ts`.

- **Versioning:** runs prepared from now on record `NEVORA_NATIVE_PAYSTUB_PDF_V2`. A run that recorded v1 renders v1 byte for byte, so stored statement fingerprints keep matching. Never restyle v1; a further change is a v3.
- **Page:** US Letter, white, 44pt margins, standard Helvetica and Helvetica Bold (pinned; WinAnsi characters only).
- **Colour:** ink `#172622`, muted `#5F6D68`, soft `#8A958F`, hairlines `#E3E9E6`, teal `#0B6E69` only for the employer line, "You take home", the final step and the take-home bar; the strip sits on the Signature sheet `#F7F6F3`. A corrected replacement uses an amber chip (`#8A5A00` on `#FBF1DC`); an original uses teal on `#EAF4F1`. Bar: net teal, taxes `#D4A24C`, other deductions `#9CBDB8`.
- **Order:** employer as a spaced-capital teal line with the statement-kind chip; "Pay statement" at 22pt bold; who and when (wraps, never collides); "You take home" with net pay at 44pt (shrinks only if it can't fit) and "This year"; one strip "You earned – Taxes – Other deductions = Take home"; a 4pt split bar drawn only when gross is positive and every part is non-negative; then "What you earned", "Taxes withheld" and "Other deductions" side by side when both are short and single-line (otherwise stacked), "Paid by your employer", References in two columns.
- **Sections:** an 11.5pt bold title, a one-line plain-language explanation at 7.5pt, 7pt column labels, 9pt rows on hairlines, a bold total. Long lists continue on the next page under "(continued)" and a slim header (employer, employee, period). Any cell, including a very large amount, wraps inside its column.
- **Footer on every page:** "This statement documents approved payroll. It doesn't confirm payment.", "Page x of y", the approval time in UTC, run and template, and "Prepared with" the NEVORA wordmark (52pt wide, embedded PNG).
- **Words:** amounts as "$1,234.56" (exact, never rounded; a negative keeps its sign); hours as "40" or "2.5" when exact, "1 h 40 min" otherwise, a fraction only when the time isn't whole seconds; rates exact ("$17/3" when they don't terminate); dates "Sep 28 – Oct 4, 2026" / "28 sep – 4 oct 2026". English and Spanish copy live in `WORDS_V2`.

## Company payroll summary PDF, template v2 — approved 2026-11-05

Jose approved the company summary mock in the pay statement v2 style. Mock: https://claude.ai/artifact/X8UmYq1BX8X9AAf5Wt1xi5. Code: `renderNativeCompanySummary` in `src/lib/payroll/native/company-summary-document.ts`.

- **Versioning:** a native run that recorded pay statement template v2 gets summary `NEVORA_NATIVE_COMPANY_SUMMARY_V2`. A native run that recorded v1 and every imported run keep the plain summary byte for byte (`NEVORA_NATIVE_COMPANY_SUMMARY_V1` in native metadata). Never restyle the plain summary; a further change is a v3.
- **Page, colour, footer:** the same as the pay statement v2: US Letter, 44pt margins, pinned Helvetica, the same colours, chips and footer. The footer says "This summary documents approved payroll." The bar shows net pay in teal and employee deductions in `#9CBDB8`.
- **Order:** company as a spaced-capital teal line with the run-kind chip; "Payroll summary" at 22pt bold; period and payday, with the employee count on the right; "Net pay to your team" at 44pt; one line on employer contributions paid on top (left out when they are zero); one strip "Employees · Gross pay – Employee deductions = Net pay"; the split bar; "Pay by employee" (name, then the employee ID beneath it, with gross and net pay, and a bold total); "Paid by the company" with employer contributions; References in two columns.
- **Long runs:** names and IDs wrap in their column; a very large amount shrinks to fit, never below 7pt. The list continues under "Pay by employee (continued)" with a slim header (company, title and period).
- **Words:** English and Spanish copy live in `WORDS` in that file. The summary uses the company's language setting.

## Owner and Manager phones: Direction B, Brand hero (Jose approved Nov 5, 2026)

Jose picked Direction B from the three premium directions ("NEVORA mobile, Direction B" mock) and asked for the Owner phone
screens to match it exactly. This section supersedes, on phones (max-width 767px) for Owner and Manager only, the corporate
phone header, page titles and card look on Home, Things to do, Schedule, Time (Timecards), Payroll and Team. Tablets,
desktop, Employees and Leads keep their current rules. Server reads, actions, links and counts are unchanged.

- **Where it lives.** `src/components/owner-b/` (kit `b-kit.tsx`, styles `owner-b.css`, Home, Things to do and Team screens)
  and `src/app/app/owner-b-shell.css` (header and tab bar). The shell sets `data-nv-b` for Owner and Manager. Each page
  renders one `BScreen` as the first child of its CorpPage; on a phone it replaces the page's other children (a `b-keep`
  child, such as Time's sheet, stays), elsewhere it is not displayed. Schedule skips it while a planning, publish-check or
  review view is open, and Time while Select or a reviewed batch is open, so those flows keep their layout.
- **Hero.** The brand teal is a place: a gradient hero under the shell's header (white wordmark; bell and avatar as 40px
  frosted circles inside 44px targets; unread is a coral dot). Title 30/36 700 white (Home's sentence 34/40), a 14px line
  under it, one white action, and live figures on frosted glass (24/30 600, 12.5px labels; a green dot for live, amber for
  late). Money screens (Payroll) use the dark ink hero. Pushed Things to do shows "‹ Home" in the wordmark's place.
- **Cards.** White, 22px corners, layered shadows instead of borders, lifted 40px over the hero, 12px apart, 14px side
  inset. Rows are 64px: face or 36px tinted icon, 15.5/600 title with its status chip beside it, 13.5px grey line, then a
  value, a button or a chevron. Chips: amber late or waiting, red stops something, green done, grey neutral; always words.
- **Faces.** Initials on one of six soft tints chosen from the name; amber ring for late, green for working.
- **Tab bar.** Frosted white, a 56×30 teal-50 pill behind the current tab's icon, 10.5px labels, a visible red count where
  the Inbox is a tab.
- **Motion.** First load staggers the hero title and each card 100ms apart (opacity, 4px blur, 12px rise, 300ms ease-out);
  reduced motion cross-fades. Buttons press to 0.96 over 150ms. No motion on routine taps.
- **Narrow phones (320–359px).** A title's actions wrap under it rather than breaking the word; a row's button moves under
  its text.
- **Honest figures.** Nothing estimated: This week shows scheduled hours, shifts per day and people from the dashboard's
  reads; Payroll shows the open payroll's own people, gross and net only once it holds amounts. Home's hero shows the date
  (Home has no location filter); the mock's labor estimate and location switcher wait for a decision and real data.

### Direction B on every other Owner and Manager phone page (Jose, Nov 5, 2026: "do all 3 passes, everything like the mocks")

Every other phone page (More, Notifications, Updates, Profile, Help, Insights, Settings and each settings page, Scheduling
rules, Week templates, Add shift, Build and publish, Activity, Who's working, Hours this week, Time corrections, Time
exports, Payroll's pages, Add employee, a person's page, account recovery, Clocker recovery, Done and older, Time off
requests, Shift requests, Availability and Delete account) takes the same look from `src/app/app/owner-b-pages.css`, a
phone-only layer (max-width 767px, under `data-nv-b`) over the corporate and Quiet kits, so markup and behavior are the
pages' own:

- **Back bars become the hero.** "‹ Back" is a 40px frosted circle with its label in white; the page title is 28/34 700
  white under it, left aligned; the bar's action (Edit, Save, New update) is a white pill. A Quiet page's large title and a
  segmented control right under it join the hero; the control is frosted glass with a white thumb.
- **Forms are sheets with a compact band:** Cancel (white) · title (17/22 white, centred) · Save as a white pill; the form
  below is one lifted white card.
- **Cards and lists** are white with 22px corners and layered shadows (no hairline borders); the teal runs 44px under the
  hero only when a card or list comes next, so a form's first label or a plain line never lands on teal.
- **Rows** use 15.5px titles and 13.5px lines with 18px sides; pills are 22px chips; primary buttons are teal pills with a
  soft shadow, secondary ones grey pills; fields have 14px corners.

## Owner and Manager desktop: Direction B (Jose, Nov 6, 2026: "i like this new design just make sure it looks organize and clean and premium")

Jose approved the "Owner desktop, Direction B" mock (50 pages at 1440px). Desktop only (1024px and wider), Owner and Manager
(`data-nv-b`); tablets (768–1023px), phones, Employees and Leads keep their own rules. One stylesheet,
`src/app/app/owner-b-desktop.css`, loaded last; no markup, server reads, links, actions or counts change.

- **Shell.** The sidebar is calm off-white with a hairline edge; the current entry is a teal-50 pill with teal text (the phone
  tab bar's mark); the Things to do count is a red badge. The top bar is flat teal (dark ink on payroll pages) with glass
  search, bell and account controls.
- **The band.** Each page's own title paints the brand band under the top bar with `border-image` (outset up under the sticky
  bar and to both edges), so the title, its sub line, back link and actions sit on teal: the main action is a white pill, the
  rest glass. Strips that belong to the title (section tabs, the Team search, week steppers, segmented tabs, Insights' and
  Activity's date lines) join the band on glass. Handled headers: corporate titles, Quiet headers, back-bar-only pages (New
  update, New location), Add employee, Add shift and Build and publish sheets, and Profile.
- **Content.** 24px under the band on the canvas; reading pages use an 860px column. Cards are white, 22px corners, layered
  shadows; a titled section is one card with its label as the header; rows are 60–64px with 22px sides and one inset
  divider; pills are chips; buttons are pills; fields have 14px corners. The Settings hub flows into two columns.
- **Main screens.** Home and Things to do show their Direction B screens (the phone kit's `b-*` look now also applies at
  1024px and wider; its layout rules stay phone-only) in a two-column grid with the live figures on glass and cards lifted
  52px over the band. Schedule, Timecards, Payroll and Team keep their desktop content (week grid, batch approval, payroll
  tabs, people list) under a taller band, with the first card lifted 52px over it. Payroll pages use the dark ink band.
- **Checked** on fictional data in a desktop browser: all 53 Owner page loads at 1440px, Home, Things to do, Payroll,
  Settings and Schedule at 1280px (no overflow) and at 900px (tablet look unchanged); the phone audit at 390 and 320px is
  identical to the previous run.
- **Inspected (Nov 6, 2026).** Five UI inspectors checked every Owner desktop page at 1440 and 1280 over three rounds
  (pixel measurements, focus, hover, open menus). Results: one 296px column edge everywhere; content 24px under the band on
  secondary pages and cards lifted exactly 52px over it on the six main screens; cards 20px apart; white focus rings on the
  band and top bar; menus on the band read dark on white; every page keeps its own actions (Save, New update) as the band's
  white pill. Left as they are: the Schedule week grid's inner insets, the dense Timecards table (52px rows, underline tabs),
  document titles, which forms carry actions on the band vs in a footer, and the loading and paused states.

### Owner and Manager: filled-data round (Nov 7, 2026)
Checked with a rich fictional business (11 people, 2 locations, approvals, requests, payroll history) at 390, 320, 1440
and 1280. Rules that came out of it: a person keeps one face tint on every screen (corporate avatars use BAvatar's tint);
lateness is amber, never red; More and the pages it opens light Home on phones; an approved timecard offers Finalize only,
live shifts read "Clocked in now"/"On break now", period totals are whole hours ("511 h") and rows "24 h 06"; the desktop
timecard opens as a right-hand panel under the top bar (QuietSheet dialogs must never be put into the page flow); the
Schedule grid is wide enough that shift times never truncate; Approve is always the teal pill and Decline the grey one;
band tabs keep their count on one line; field groups are one white card; payroll pages wear the ink hero on phones too;
owner-only pages (Payroll, Settings) show a Direction B notice to Managers. Never nest :has() inside :has() — browsers drop
the whole rule.

## Employee phones: Direction B (Jose, Nov 6, 2026: "lets built it, lets make sure everything is exactly the same")

Jose approved the "Employee mobile, Direction B" mock (25 phone pages, polished twice). Phones only (below 768px), Employee
role only: a Lead keeps the v5 look while that role is on hold, and the employee's tablet and desktop layouts are unchanged
(`owner-b-desktop.css` skips `[data-employee-mobile]`). The shell sets `data-nv-b` for employees; the kit, shell and page
layers are the Owner's, plus `src/components/employee-b/` (one screen file and stylesheet per group).

- **How a page is built.** Each employee page draws a `BScreen` as a direct child of its `.c-page`, from the same reads,
  links, actions and states as the corporate layout beside it; CSS shows one per width. Pieces that hold state exist once:
  forms stay in the page and are restyled as the screen's card (`b-keep`); the shift sheet and the weekly confirmation mount
  by viewport (`employee-b/viewport.tsx`, the CSS breakpoint exactly). Focus moves to whichever presentation is on screen.
- **The look.** Teal hero (dark ink on Pay), white title 30/36 with a 14px sub 2px under it, glass figures and segments
  (34px thumbs), white cards lifting 40px over the hero, 12px apart, 46px card headers, 64px two-line rows and 56px one-line
  rows with text 18px in, Phosphor bold icons in 36px tinted circles (grey by default; colour only for meaning), 22px chips in
  rows and 24px in card headers, one empty state (48px grey icon, title, line), notes 18px in, forms as one white card with
  48px fields and the full-width primary at the bottom. Header: white wordmark or the back circle and label, the bold bell
  with a coral dot, a 36px avatar; forms (Fix my time, Request time off, swaps, can't work) and More and Notifications hide
  the bell and avatar; forms also hide the tab bar. Tab bar: Pay is a receipt, Requests a clipboard, filled when active;
  shift swaps, open shifts and Availability light Schedule.
- **Data rules over the mock.** Pay statements carry no amounts, so Pay shows paydays, work weeks and the PDF; employees
  can't see who else is on a shift; Home's figures are hours worked this week (the Time tab's own read) and the next payday
  (pay schedule); hero figures hide when there is nothing to show.
- **Inspected (Nov 6, 2026).** Three rounds of UI inspectors checked every employee page at 390 and 320px (and 1440px for
  desktop leakage) against the mock with pixel measurements; their findings are fixed in the round commits.
- **Round 4 (Nov 7, 2026, filled data and interaction states).** Status chips keep their tone at a row's end (amber
  waiting, green approved, grey decided, including Declined), and a row's value is 15.5/700 ink; on 320px phones a chip at a
  row's end moves under the row's text. "Waiting on teammate" reads "With teammate" on phones. Dotted lines ("Customer
  Support · Main Office") wrap between whole segments and never start or end a line with a "·" (`Dotted` in
  `employee-b/parts.tsx`). More and the pages it opens (Profile, Help, Account, Notifications, Updates) light Home, with
  `aria-current="true"`. Focus rings are white on the teal hero and drawn inside full-width rows. A field's error sits
  under that field. Offline is one dark pill above the tab bar. The shift sheet's shift card keeps its 16/18px inset. Open
  shifts say "Next week" on the place line, not as a chip. Help, Calendar and Privacy open with the same grey down caret.
  A phone held sideways keeps the corporate page (unchanged; an 844x390 full-page screenshot loses touch emulation and
  draws the desktop rail, which is a capture artifact).

## Direction B for the remaining surfaces (Jose, Nov 8, 2026: decisions on the mocks)
Mocks: Lead (phone + desktop), Employee desktop, Tablets (Option A vs B), Sign-in/public pages + Clocker.
- **Lead.** Leads use the Employee's Direction B screens and tab bar (Home, Schedule, Time, Pay when statements are on,
  Requests; More on the avatar). Their extras live where they belong: "Today's team" (Message today's team) on Home and the
  "Shift lead" marker on shifts and in Schedule. Desktop: the Owner desktop shell with Lead's entries; Home's white action
  is "Message today's team"; desktop Profile adds a small "Calendar and alerts" card.
  Built Nov 8, 2026: the shell sets `data-nv-b` and `data-nv-corp` for every role, so a Lead gets the Employee's
  Direction B screens, tab bar (Home, Schedule, Time, Pay when statements are on, Requests; More on the avatar), sidebar,
  desktop layout and finder (`navigation.ts`, `app-shell.tsx`, and each page's `corporate` choice now include LEAD). The
  Lead's own pieces are small additions to the Employee screens: Today's team on Home (Message today's team opens the
  existing Updates compose; shown when Updates is on, as before) and, on desktop, the band's white "Message today's team";
  "Shift lead" with "You're the shift lead today" on the shift card and a Shift lead chip in Coming up; a "Calendar and
  alerts" card on desktop Profile. Tablets (768–1023px) show what an Employee's tablet shows (Today's team waits for the
  tablet layout). Not matched: the mock's third glass figure (On shift now), the sidebar's role line and profile footer and
  the top bar's breadcrumb (the Employee desktop shell is kept, with its Search), a Shift lead chip in the Schedule week
  card, and the single-column desktop More (the Employee's two columns are kept). The On shift now figure, a role line
  and the week card's Shift lead chip were built in the final round (below).
- **Employee desktop.** The Owner desktop Direction B system for Employee pages (sidebar Home, Schedule, Time, Pay,
  Requests, More: Updates, Notifications). A shift opens as a right-hand panel (like Owner timecards); Schedule has a
  seven-day week card; the Notifications sidebar count is teal (not urgent); the Requests band shows Waiting and Needs your
  answer counts. Pay statements show no amounts.
  Built Nov 8, 2026: from 1024px an Employee page shows its Direction B screen (the phone's `BScreen`, same reads, links,
  actions and states), laid out by `src/app/app/employee-b-desktop.css` over the Owner desktop shell (`owner-b-desktop.css`
  now serves every `data-nv-b` role). Pages whose B screen lives in the phone presentation (Requests, Pick up and swap,
  Time off, Availability, the request forms, Updates, Notifications) take it there too (`useEmployeeBScreen`), and the
  shift sheet and weekly confirmation mount on the B side (`employee-b/viewport.tsx`). Desktop-only pieces are marked
  `eb-desk` (the seven-day week card, band actions, the Requests figures and Shift requests card); phones and tablets are
  unchanged. Round 2 (Nov 8): Past timecards opens the week beside the list, Pay history is one table, Availability draws
  each day's hours as bars on a 6 AM – 12 AM line, Privacy and Terms list their sections on the left, Write an update and
  the other band actions sit on the band, tabs carry their counts, and the shift panel says what changing it means.
  Search (a default until Jose decides): Employees get the top bar's Search on desktop, listing only their own pages
  (Home, Schedule, Time, Pay, Pay history, Requests, Time off, Pick up and swap, Availability, Notifications, Profile,
  Help); no actions, people or places, and no manager read. For you as a list and its detail side by side was built in the
  final round (below), with the request's own read fetched when it is chosen.
- **Tablets (768–1023px), all roles: Option B "small desktop"** — the desktop Direction B with the collapsed icon rail (48px
  touch targets), as workforce web apps do on tablets; phones keep the bottom tab bar, landscape phones keep the phone
  layout. The Schedule week grid stays a week grid at 768 (long times may take two lines).
  Built Nov 8, 2026: the desktop Direction B layers (`owner-b-desktop.css`, `employee-b-desktop.css`, the kit and Employee
  look rules, and the Employee B-screen hooks) now start at 768px, except on a phone held sideways: a touch screen
  (`pointer: coarse`) under 501px tall keeps today's phone presentation (media `(min-width: 1024px), (min-width: 768px) and
  (min-height: 501px), (min-width: 768px) and (pointer: fine)`). The sidebar is the existing icon rail (48px targets, labels
  as tooltips and aria-labels, a red Things to do badge, a teal Notifications badge, the workspace tile on top); a tablet
  block at the end of each layer moves the page 28px from the rail, keeps Owner Home's Needs you across with Payday and This
  week side by side, keeps the Employee and Lead Home's two columns, and stacks the other two-column screens in the phone's
  order. The Owner week grid holds from 560px of content (it was 760), so it stays a week grid at 768. The shift panel and
  the timecard panel are right-hand panels as on desktop.
- **Sign-in and public pages.** Phone: teal brand area (wordmark, Español, greeting, workspace) with the form as a lifted
  white card. Desktop: teal brand panel (the app's own product line) beside a 440px form card; policy, 404 and error pages
  use the band with an 860px reading card. Keep the time-of-day greeting on phones. The decorative "404" goes ("Page not
  found · Error 404" stays). Status colours: red stops you, amber means wait, green is done.
  Built Nov 8, 2026: the Quiet sign-in shell (`QuietAuthShell`: sign in, Forgot access, New password, Activate account,
  Welcome and Access help) and the policy pages (Privacy, Terms, Support, Account deletion) take
  `src/components/auth-premium/auth-b.css`. Below 1024px (phones, tablets and phones held sideways) the top bar, the back
  link and the title paint a teal band and the form is a lifted white card; from 1024px a teal brand panel (wordmark,
  "NEVORA Workforce", the brand line and its support line in EN or ES, Powered by VELANI LLC) sits beside the 440px form
  card, with Español as a pill at the top right and the links under the card. Policy pages are the band with an 860px
  reading card on every width. 404 drops the decorative "404" and reads "Page not found" over "Error 404" on the band with
  its card and the Clocker hint. Errors are red, notices green. Forms, actions, messages, redirects and copy are unchanged;
  the Clocker's routes and styles are untouched. The shared error screen and the mobile-access variant were done in the
  final round (below); not built: the error line inside the card as the mock draws it.
  Nov 8, 2026 (small round): on a desktop the policy pages (Privacy, Terms, Account deletion) list their sections on the
  left as a sticky contents card beside the reading card (a link jumps to its section and opens it); Support, with no
  sections, keeps one card; phones and tablets are unchanged. Owner payroll's Fix page says "Nothing stops this payroll"
  in the Owner empty-state card (on the card's text edge, not centred), and on phones a payroll's totals sit on the
  18px text edge like the People row and every other row.
- **Clocker.** Release 1 kept its tablet design until Nov 8, 2026; it is now Direction B (next section).
- **Final round (Nov 8, 2026; decisions taken for Jose by the coordinator).**
  Decisions: (1) Search: Employees and Leads keep the desktop Search listing only their own pages (the default recorded
  under Employee desktop is now the decision). (2) Lead desktop shell: it stays the Employee shell; the only addition is
  a role line under the workspace tile, "Lead · <their location>" from data the shell already has. The shell has no
  location in hand, so it reads "Lead"; Employees show nothing new. The line shows with the workspace name only (not on
  the icon rail, not on phones).
  Built: For you on a desktop (1024px and wider) is the list with the chosen swap or offer beside it: the right-hand pane
  shows the first request until one is chosen (the My schedule card when the list is empty) and holds the request
  page's own cards (status, the shifts, Your response, history). Its details come from the same per-request read the
  request page uses, fetched in the browser when it is chosen; the list read, the endpoints and the response handlers are
  unchanged, and a response is sent only while the pane still shows that request. Enter on a row shows it and moves focus
  to the pane's heading; Escape (or the Back to the list control, shown on keyboard focus) returns focus to the row; a
  click keeps focus on the row; a row's address still opens the request page in a new tab. Phones and tablets keep
  opening the request's page. Lead Home: with a current shift the hero's first glass figure is the green dot with "On
  shift now", the time range and "Shift lead · <role>" when they lead it (from the snapshot's current shift); on a phone
  it takes the first row and This week and Next payday share the second, so it fits at 320; tablets and desktops keep
  three across. Employee Home is unchanged. Schedule week card (desktop and tablet), Lead only: a "Shift lead" chip on
  the day block of each shift they lead ("Lead" on a tablet's narrow day), from the existing designated-lead flag; the
  block's status chip no longer repeats it. Public error screen: the root and global error boundaries show the 404's
  Direction B band ("This page could not be loaded" over "Something went wrong") and reading card with the same words,
  Try again (the same retry) and Go to sign in, for every address outside /app; /app addresses keep the in-app screen
  exactly. Mobile Access (off in production) on a phone: its header and back link paint the teal band and its form card
  (or Welcome's and Access help's content) is the lifted white card with the title in ink and the passkey button at the
  card's foot; tablets and desktops were already the Direction B sign-in. The Clocker is unchanged (captured before and
  after, pixel-identical).
- **Phone app screens and the Owner device popover (Nov 9, 2026).** In the NEVORA phone app (user agent
  `NEVORA-Native/iOS/1` or `/Android/1`) the Employee's Alerts page is the browser Alerts screen's Direction B: the band
  with the way back to Notifications, one card with the state as a 64px ring (teal on, red blocked, amber check, grey off
  or checking), its explanation and the stacked pills (Turn on alerts, Check again, Turn off alerts as a red outline,
  Review app setup); the turn-off and use-for-this-account confirmations are their own cards under it, and when the
  workplace hasn't made app alerts available the card says so. Same words, handlers, focus and `data-native-*` hooks;
  the card view stays as the sideways-phone fallback (`native-shell/device-settings.tsx`). "Use NEVORA in your web
  browser" (the app's Manager and Lead screen) is the 404's band with the wordmark and title, one card with its two
  lines and the Sign out pill (same form action). The Owner's Device settings popover (browser web push, and the phone
  app's card) is a 22px white card with the soft layered shadow, an Inter title with Done as a quiet pill and 48px pill
  actions; above the tab bar on phones, centred over a light scrim from 768px (`portal-device-setup.css`). In the app
  the Owner has no visible opener for it (the Profile row is gated by the browser web push flag).

## Leave, staffing repairs, coverage and failure recovery (Nov 9, 2026; Jose approved Codex's backend repairs)
Contract: `docs/handoffs/business-backend-repairs-20261109/CLAUDE-CONTRACT.md`. Direction B values only; no new colours, type
or components beyond the small pieces below (`src/components/leave-staffing/`, `src/components/coverage-minutes/`).
- **Before Approve.** A waiting time-off request's page (Owner, Manager) reads `/api/manager/time-off-staffing` for the
  request's weeks and shows a "Published shifts" card above Decline / Approve: no overlap (green ring), or the person's
  overlapping published shifts (day · time · place) with what approving does ("The whole shift (8 h) would need someone
  else", from `overlapMinutes`) and that approving keeps the shift published and makes it a shift to fill. Checking,
  "Couldn't check for shift conflicts" (with Try again; never "no conflicts"), expired ("Check again before you decide"),
  paused and too long (over six weeks) are their own states. Approve is the same form and handler. In Things to do a
  waiting row keeps Decline and shows Approve only once that check came back clear; otherwise its teal button is Review
  (the request's page) and the row says "On the schedule: Tue, Nov 10 · 7:00 AM – 3:00 PM · …" or why it couldn't check.
- **Shifts to fill.** An approved-leave repair (`purpose: STAFFING_REPAIR`) is scheduling work, never a decision: "Fill
  Maria Rivera's shift" over its day, time and place, an amber "Approved leave" chip (red "Needs an Owner" when the approval
  had no reviewer) and Fill, which opens the schedule with week, location, person and repair kept (`#leave-repair`). It is
  its own group first in the Open shifts card of Things to do (`#todo-repair`), a row in Home's Needs you ("Fill 2 shifts
  for approved leave"), "Shifts to fill" on the older Home card, and its own group in Tasks. No Approve, Decline or dismiss
  anywhere; it goes away only when a published schedule no longer overlaps the leave.
- **Schedule from a repair.** A note card (amber edge, calendar ring) leads the page: "Fill Maria Rivera's shift", the
  approved leave over this published shift with its length, "Assign someone else or change the shift, then publish. Draft
  changes don't clear this", who owns it (you, the approving manager, or an Owner when unassigned) and Open the shift (the
  existing edit). It takes focus on arrival; the phone opens on that day and marks the person's shift "Approved leave";
  the desktop grid marks the person's row with an amber edge. Once published away it says "This shift no longer needs a
  replacement". The note reads its data through the authorized read; the link's parameters only choose it.
- **Employee and Lead.** A request's page adds "Your shifts during this time off" when it overlaps their published
  shifts: approved leave reads "Your time off is approved" (green), the shifts are listed apart, and a calm line says the
  manager will take care of them (no cover or swap needed); waiting requests say the manager will see them. Nothing shows
  until the check is back; a failed or expired check says so with Check again. Only their own records are read.
- **Coverage.** Coverage is schedule health's `coverageMinutes`: Staffing, Positions and Lead as three separate figures
  ("58%" over "193 h 30 min of 336 h"), never summed; no requirement reads "—" ("No lead required"); coverage rules not set
  up read "Not set up", never 0% or 100%; a shortfall's figure is amber and never rounds to 100%. Shown on Home's This week
  and the Schedule (phone: the hero's week card; tablet and desktop: under the grid's bar), for the chosen location. The
  phone Schedule's day bar (assigned rows over assigned plus open rows) is gone; open shifts keep their own counts.
- **X-Nevora-Failure.** One mapping (`src/lib/http/nevora-failure.ts`) and one notice (a white 22px card above the tab bar
  on phones, bottom right on desktop): session ended (Sign in), access changed, page out of date (refreshed with current
  authority), connection can't be confirmed (no sign-in suggestion, no address shown) and a malformed request (no retry as
  another command). Reads clear their data for the first four and say "couldn't load" (unknown, never zero) for an
  unavailable source; a conflict rereads. Command bodies (unknown outcomes) still decide outcomes and operation IDs are
  never remade. Used by the Action Center, Things to do's count, timecards, Insights, time corrections and the leave reads.

## Clocker Direction B (Jose approved the round-2 mock, Nov 8, 2026)
Mock: scratchpad mock-clocker (37 frames, sections 1–6). Direction B is now the **only** Clocker presentation.
- **Retired:** the `NEVORA_CLOCKER_UI_V2` switch (no longer read; harmless if still set) and the Signature deep-teal
  Clocker look with its Spanish second lines. Removed: `clocker-shell/setup/pin/punch/v2.module.css`, `clocker-motion.ts`,
  `CLOCKER_ES`/`<Es>`, and the Clocker's dark-mode rules. Kept from the light presentation: the complete English/Spanish
  switch remembered per tablet, "Stay on break", and the status words the scripts press. Kiosk buttons and headings are
  sentence case apart from the exempt words (Clock In, Clock Out, On Break, Clocked In, Off Clock, Try Again, PIN, NEVORA,
  Clocker; NV-173, Nov 10, 2026).
- **Layout:** a teal band (landscape: a left panel, 320–480px; portrait and phones: across the top) with the wordmark and
  "Time clock", the company logo chip when a logo is set or else the workspace name chip, the live clock as the large
  figure (about 120px landscape) with the location pill and date under it, and the tablet status in glass at the foot.
  The task is one lifted white card (22px); in portrait it sits low, toward the hand. Light only, Inter (bundled).
- **Rings and icons:** every headline status icon is a 64px ring: red stop, amber wait or check, green done, teal
  information. Phosphor bold. Action rows are 84px with a 56px icon circle and 28px icon.
- **PIN:** 76px keys in landscape, up to 96px in portrait (grow with the screen's height), a teal-ringed field, dots fill
  teal, a pressed key takes a teal tint. A wrong PIN: the field turns red and shakes once (220ms), the digits are already
  cleared (as before), and the message sits under the field with an icon. Too many attempts (amber hourglass) and PIN
  check unavailable or no connection (red Wi-Fi-off; red tablet for "Reconnect this tablet"; red for "could not clear")
  replace the keypad with one state card and the existing Check connection. No lockout countdown: the server's
  `retryAfterSeconds` is a fixed 300, not the time left. A browser-level failure ("Failed to fetch") now reads as the
  server's own "PIN verification is unavailable. Check the connection and try again."
- **Clock state:** the person's initial in their face tint (from the first name, the only name the kiosk has) beside
  "Hi, James."; the state chip (Off clock grey, Clocked in green, On break amber); the likeliest action leads in teal. Done
  is a full-width 56px secondary button; Refresh clock state and, when the tablet holds saved references, Help with a
  saved action are teal links under it. No scheduled-shift line (the clock-state read has no schedule).
- **Recorded:** a 96px green check that draws in, the recorded time as the hero figure, and a new line (approved copy):
  "Have a good shift, {first}." / "See you next time, {first}." / "Enjoy your break." / "Welcome back." (Spanish in
  clocker-copy.ts). "Saved at …", the action reference and the 8-second bar stay. Recording says what is being recorded
  ("Clocking in {first}…" and the others) with a progress bar.
- **Motion:** the shake, check draw-in and progress run only without reduced motion; under reduced motion the field only
  turns red, the check fades in, and bars and spinners are still. Buttons press to .96; keys use the tint; hover only on
  hover-capable screens; no tap-highlight flash.
- **Unchanged:** the flow, every timer (20s PIN idle clear, 30s private screen, 10s reminder, 8s receipt), PIN limits,
  punch rules, the recovery journal, the photo flow, privacy clearing (Escape, hide, leave), and every request and
  response contract. Keyboard: the PIN field has focus, digits type in, Enter submits, Escape clears; Tab starts at Skip to
  time clock, then the keys, Continue and Español; each new state focuses its heading.


## Direction B foundation: tokens and shared specs (review batch B1, Nov 10, 2026)
Source: `docs/product/review-2026-11-10/` (batch B1). These settle values the review found drifting between layers. They
change no flow, read, handler or contract.
- **Tokens:** `src/app/b-tokens.css` defines the `--b-*` set on `:root` (imported in the root layout), so the shell, the
  desktop and tablet layers, the Clocker and the public pages can read it; `owner-b.css` keeps its own copy with the same
  values. Only colours, sizes and timings live there; it paints nothing. `src/app/app/b-foundation.css` (imported last in
  the app layout) holds the shared rules below.
- **Band:** one gradient, `--b-band` = 160deg #0C726C 0% / #0B6E69 40% / #08504C 100% (no lighter start, no highlight under
  text); `--b-band-solid` #0C726C is painted beneath wherever the band is a border-image, so contrast tools read the real
  pair (from 768px this includes the back-link row above a band title, `b-foundation.css`, Nov 16, 2026). Text on the band: `--b-on-band` #FFFFFF for titles, figures, labels and anything on glass; `--b-on-band-2`
  rgb(255 255 255 / .86) for sub-lines on the solid band only (4.7:1 at the lightest stop). No other white alphas.
- **Greys:** `--b-grey` #6A7176 on white (inactive tab labels too, 10.5px stays); `--b-grey-on-fill` #5E666B on grey and
  tinted fills; `--b-field-edge` #8C9397 for field and switch edges (3:1). Counts are 12px/700; nothing else below 12px
  except the 10.5px tab labels; `.c-ampm` is .85em.
- **Status colours:** red stop, amber wait or check (an unassigned repair is amber "Not assigned"; a call-out, an
  update that needs you, "not set up" counts, Needs reply), green done (Published, finished setup steps), teal
  information. The bell's unread mark is a coral dot (`--b-coral` #FF6B5E) at every width; sidebar counts are teal.
- **Elevation:** `--b-elev-1` (cards), `--b-elev-2` (sheets and menus), `--b-elev-glow` (the teal primary), one shadow
  colour rgb(16 40 38).
- **Pills:** every button, chip and segment thumb on B surfaces is a pill (999px), including `.b-btn--full`, `--big`
  and the ink tile's button. One teal primary per screen; rows in a list share one kind (ghost), 44px tall, 96px min.
- **Targets:** 44px hit areas (the kit's `::after`) on week arrows, sheet Save/Edit, segments, glass buttons and row
  buttons; 48px footer actions. Touch tablets (`pointer: coarse`, 768px and up) get a 44px control floor and a 48×48
  rail with labels.
- **Focus:** one ring, `--b-focus-width` 2px at a 2px offset: teal #0B6E69 on cards and the canvas, white on the band;
  inside rings where a card or strip clips (first/last rows, live tiles, the selected day).
- **Hover, press, disabled:** hover only inside `@media (hover: hover)`, `--b-hover` #F7F9F9 in white cards; press is
  scale .96 over 150ms ease-out (none under reduced motion); disabled is #F0F2F3 with #8C9397 text, no opacity fades.
- **One select:** 48px, radius 14, 16px text, 1px `--b-field-edge`, a bold 16px CaretDown in #6A7176.
- **Disclosures:** CaretDown (rotates when open) for anything that expands; CaretRight only for rows that navigate;
  timecard rows always show their chevron.
- **Icons:** Phosphor bold in the shell (tab bar, sidebar, rail, desktop bell, menus); the current tab is filled.
- **Theme:** light only. `nv-theme` is cleared and dark rules are gone from the B layers.
- **Type roles (defined, adopt page by page):** caption 12.5/16, meta 13.5/18, body-sm 14.5/20, body 15.5/22,
  title-sm 17/22.
- **CSS layering plan (NV-066, NV-234, NV-235, NV-236; not done in B1):** move each era into `@layer base, signature,
  clean, corp, quiet, b` imported from the app layout, then remove `!important` and the fake-id `:not()` steps file by file,
  starting with `owner-b-shell.css`; fold the shared B-screen desktop rules of `owner-b-desktop.css` and
  `employee-b-desktop.css` into one block keyed on `[data-nv-b] .b-screen` and decide their 13 conflicts once; fold
  same-file duplicate rules and split mega-selectors per page pattern; only then audit what B still takes from
  `premium-clean-manager.css`, `portal-premium.css` and `globals.css` and stop setting `data-nv-clean`. Each step needs a
  full-route visual diff, so it is a batch of its own. B1 did the safe part: `:not([data-nv-b-off])` became `[data-nv-b]`,
  the dead `employee-style.css` / `data-nv-e5` rules and the dark blocks were removed.
- **Still to adopt elsewhere:** the Clocker ("TIME CLOCK" label) and the sign-in and public pages (band text, auth
  buttons) should read `--b-on-band`/`--b-on-band-2`, `--b-band`, the pill radius and the focus pair from `b-tokens.css`.

## Flows and states (review batch B2, Nov 10, 2026)
Source: `docs/product/review-2026-11-10/` (batch B2). No read, handler, authorization or contract changed.
- **Offline (Jose, Nov 10):** when the connection drops and the person is still here, every page keeps what it loaded,
  read-only: no more reads, no expiry, and the page's action pills and form submits are disabled (the disabled pair;
  rows that only open details still work). The shell's line says "Offline · updated 9:24 PM" with an amber dot (the oldest
  time a page holds); if nothing is held it says "You're offline. Reconnect to see the latest." Stepping away (window
  hidden or blurred) still clears, as before, and reconnecting runs a fresh check. The X-Nevora-Failure clears are
  unchanged. Readers use `controller.hold()` (`src/lib/private-snapshot-client.ts`) or the same rule
  (`src/lib/offline-hold.ts`); the access frame keeps its page the same way.
- **One state card:** `BState` in the kit: a 48px icon circle (grey loading or locked, amber offline or paused, red
  failed), a 16/22 title, one line and one teal pill, left-aligned. The access frame's paused/failed state, the
  employee state cards, the in-app 404 and every closed page use it. Say the state once.
- **Closed pages:** never a silent redirect. `OwnerOnlyNotice` says whose page it is, names the workspace's Owners when
  they can help ("Jose Natal can give you payroll access.") and offers the page that does the job for this role.
- **Manager navigation** is built from the last current scope while a check is slow, failed or offline; an access
  denial forgets it. The separate "Management menu unavailable" card is gone; the page's one Try again also re-checks the
  menus.
- **Things to do** lists reviews that wait (time corrections, timecards) after today's cards under "Waiting for review";
  today's count is unchanged. "Done and older" is "Later and done" (plan ahead and earlier this week).
- **Counts name their scope** ("Oct 26 – Nov 1 · 3 need attention first"); the Timecards filter is "Need review", distinct
  from "Approve N ready". Home's Payday never says "Ready now" for unreviewed work, and its unlabelled segments are gone.
- **Approving a timecard** keeps the table while the fresh read runs in the background; the batch controls show only for
  a selection, a review, results or an unknown outcome.
- **Schedule:** Add shift and Build and publish are in the "…" menu at every width; the band's white pill is Publish while
  something waits, otherwise Add shift. A shift on a day of full-day time off has an amber ring, a warning glyph and
  "Needs cover".
- **Menus and sheets:** a sheet is modal (the rest of the page is inert); a menu popover is a named group; the finder keeps
  the current option in view, is 22px with the popover elevation, and lists every Employee page plus three actions
  (Request time off, Swap a shift, Set availability; Jose, Nov 10). Phone sheets sit on the bottom edge; scrims cover the
  whole window.
- **Help** is in the account menu and above "Powered by" in the sidebar.

## Owner and Manager polish (review batch B5, Nov 10, 2026)
Source: `docs/product/review-2026-11-10/` (batch B5). Presentation only; reads, handlers and contracts unchanged.
- **Later and done** is a Direction B page on phones too (the band with "‹ Things to do"), no white header.
- **Row icons:** every corporate row that leads with an icon (More, Settings, Pay history, Time tools) draws it in a 36px
  teal-50 circle with an 18px bold glyph; Settings rows each have one.
- **Status chips:** off-target hours are chips (amber "16 h over", grey "8 h under"); Insights' over-plan bar is teal to
  the plan and amber past it, with an amber "+38 h over plan" chip; "not set up" is an amber chip; decided time off has a
  green "Approved" or grey "Declined" chip; relative times always read "… ago".
- **Desktop schedule grid:** published blocks teal-50 with teal text, drafts grey, open shifts an amber dashed outline, a
  12px position line, and a three-chip legend beside the week's state; the person column is at least 200px.
- **One read-only field:** a grey value with no field edge, a 16px bold lock and the reason under it (Edit shift's
  Location; the Company profile pattern). Phone in an Owner's profile opens their team page (a chevron) like Email.
- **Single choices** show a radio circle (teal ring and dot when chosen). A feature that can't be turned off now is drawn
  on, with a lock. The Branding preview has a dashed edge and a "Preview" tag, and its button is a pill.
- **Panels and sheets (Owner/Manager):** title left at 20/26 700, Done a teal 600 text button with a 44px target.
- **Empty states** use the state card (icon circle, 16/22 title, line, pill), left-aligned (Payroll's "This payroll isn't
  available").
- **Payroll:** an overdue period's Prepare is the page's one filled action; the current period's button steps back.
  Documents have one labelled Download pill beside View.
- **Finder:** each row leads with its kind in a 28px circle (bolt, page, initials, pin); a typed query that matches more
  than a group shows says "6 of 11 people · keep typing to narrow".
- **Activity:** newest first with Today on top; anything dated after today is one "Coming up" card with amber icons.
- **Punch photos off:** the moment switches are disabled and look it. Things to do's More shortcuts are sticky on desktop.

## Employee, Lead, tablets and the phone app (review batch B6, Nov 10, 2026)
Source: `docs/product/review-2026-11-10/` (batch B6). No read, handler, authorization or contract changed; server and
native needs are listed for Codex.
- **Lead Home (Jose approved NV-161, NV-289):** when the hero already shows "On shift now", the shift card is "Your shift"
  with the Shift lead chip only (no "Until" chip, no sentence). Things to do comes before Today's team; on desktop and
  tablets Today's team and Coming up are one right-hand column (no hole; focus goes left column, then right). The
  "isn't published yet" note is Coming up's footer.
- **Shift lead marker:** it leads a row's sub-line ("Shift lead · Customer Support · Main Office") on Home and Schedule, so
  Now, Starts in and Tomorrow never hide it. When a Lead leads every shift of the week, Schedule says "You lead all 7
  shifts" once (week card header, list header) and only today's block keeps the chip.
- **Schedule (desktop, tablets):** Confirm this week leads the page across its width; a confirmed week shows a green
  "Week confirmed" card in its place; the button keeps its place and width while it confirms. The week card's footer
  keeps only the publication sentence; Coming up beside it shows two rows on desktop. Day blocks share one height, their
  chips sit in one row at the foot on white; on tablets a block is the time (two lines when long) and its chip.
- **One edge:** the glass figure strip spans the grid; reading pages are one 812px column, band action included; card
  text blocks use the rows' 22px inset on desktop; Updates' search starts on the band's text edge.
- **Counts on tabs** are a small pill beside the label at every width (amber for For you). **Write an update** is the
  band's action at every width (glass on the phone). Earlier notifications show their date once, with a chevron.
- **Forms:** Delete account hides the tab bar, bell and avatar on a phone; Delete my account is a working red pill from the
  start; the "I understand" line is a 48px target; on desktop "Confirm it's you" is the card (no card in a card). Every
  role's delete flow uses a checkbox and a red-tinted "access ends" icon. Fix my time is one white card over the hero.
- **Bare links:** `/app/exchange/swap` and `/app/exchange/callout` without a shift open Schedule asking for the shift
  (`?intent=swap`, `?intent=callout`), never a silent list.
- **Phone app:** the Alerts card has "This device" as a grey eyebrow over the ring and a failure's own message inside the
  card (amber); the Owner's Profile row "Alerts on this phone" opens the app's alerts popover; the unsupported page shows
  one wordmark.
- **Motion:** the hero never fades in; the cards' entrance plays on a session's first page only (`b-entrance.tsx`).
- **Not done here:** landscape phones (NV-274) still keep the corporate phone page: moving them needs the B layers'
  phone media queries rewritten as one alias (B8's layering work); recommended target is the tablet layout. Done in review B8 (below).

## CSS layering (review batch B8, Nov 10, 2026)
Source: `docs/product/review-2026-11-10/` (batch B8: NV-066, NV-234, NV-235, NV-236, NV-274). Presentation only; no read,
handler or contract changed. Proved with a before/after pixel diff of every Owner, Manager, Employee, Lead and public route at
390, 768, 900, 1024, 1440 and 844×390 (touch), and a computed-style comparison of every element (interactive states forced).
- **One layer for Direction B (the rule for new CSS).** The Direction B app stylesheets (`owner-b-shell.css`,
  `owner-b-pages.css`, `owner-b-desktop.css`, `employee-b-desktop.css`, `b-foundation.css`, `components/owner-b/owner-b.css`
  and `components/employee-b/*.css`) put every `!important` declaration in `@layer nv-b { }`. A layered `!important` beats
  every unlayered `!important` (globals, Signature, Clean, Corp, Quiet) whatever its specificity, so a Direction B rule needs
  no fake-id ladder (`:is(#c-root, html)`, `:not(#nvd-none)`, repeated attributes) to win; inside `nv-b` only Direction B rules
  compete, by specificity, then load order. New Direction B CSS:
  - goes in the file's `@layer nv-b { }` block with plain selectors (`html body .app-shell[data-nv-b] …`), `!important` when it
    must beat an older era's rule; no new fake ids;
  - keeps normal declarations outside the layer (a layered normal declaration loses to every unlayered one), in the file's
    "Unlayered" tail;
  - never adds another layer name and never puts an older era's file in a layer: its `!important` rules would then beat
    Direction B (for `!important`, the earlier layer wins and layered beats unlayered). Wrapping only some eras is how
    precedence flips silently;
  - never moves an `nv-b` declaration out of the layer without a check: outside, it loses to every layered one.
  The unlayered tail of each file also keeps 42 `!important` declarations whose older competitor must keep winning
  (the phone bell's count, which renders as a teal numbered badge, not the coral dot the B1 spec describes; a few sidebar
  and avatar colours; see the files). Where a fake id is still in a layered selector it orders two Direction B rules
  (206 rules); remove it only with a computed-style check.
- **Counts (whole B set, comments excluded):** `!important` 4,003 → 3,982 (3,940 of them now inside `nv-b`); fake ids
  `:not(#…)` 1,193 → 282 and `:is(#c-root, …)` 4,993 → 2,009. Of what is left, 47 `:not(#…)` and 1,391 `:is(#c-root, …)` sit in
  the unlayered tails on normal declarations, which keep their original selectors (they still compete with the older eras by
  specificity); inside the layer 235 and 596 remain, each one ordering two Direction B rules.
- **One phone (NV-274).** `src/lib/b-viewport.ts` defines the B breakpoints once: phone `(max-width: 767px)`, wide
  `(min-width: 768px)` (tablet `and (max-width: 1023px)`, desktop from 1024px). The B stylesheets use only these (and 359px,
  819px, 1279/1280px refinements, `(pointer: coarse)`, `(hover: hover)`, reduced motion); never height or orientation
  (`src/app/app/b-viewport.test.ts`). The Employee viewport hooks, the finder, Timecards and the top-bar slot read the same
  alias. **A phone held sideways (844×390, 932×430) gets the tablet layout** (icon rail, flat teal top bar, the band) for
  every role, as the B6 agent recommended: at 390px tall the phone layout's floating header and tab bar left too little page.
  `kit.css` tablet tokens follow, and the older app stylesheets lost their "phone held sideways" alternatives (every media
  alternative that needs `max-height` ≤ 500px with `pointer: coarse`, and every "except a phone held sideways" condition;
  `src/app/globals.css`, `corp-shell.css`, `portal-*.css`, `premium-*.css`, `clean-manager/*`, `quiet.css`,
  `employee-mobile/*` and a few page files), so their phone shell no longer bleeds under the tablet layout; the five
  `globals.css` "short window" phone-shell queries (`(max-width: 1000px) and (max-height: 500px)`) now add
  `(pointer: fine)`, so a short desktop window keeps them and a phone held sideways doesn't. Nothing changed for any
  viewport that is not a touch screen 500px tall or less. Public pages (sign-in, recovery, Mobile Access) and the
  Clocker keep their own landscape rules.
- **One B screen on wide screens (NV-234).** `owner-b-desktop.css` opens with one block keyed on `[data-nv-b] .b-screen` (every
  Employee and Lead screen, and Owner and Manager Home and Things to do, the only Owner screens shown wide) holding the 37
  declarations both roles repeated; `employee-b-desktop.css` keeps only what differs. The 13 conflicts were decided once there:
  
  | Piece | Owner | Employee | Decided | Why |
  |---|---|---|---|---|
  | Band action (white/glass pill) height | 48px (kit) | 42px | 48px, pill | 48px targets; pills (B1) |
  | Figure label (`.b-live__l`) | 13/16 | 13.5/19 | 13.5/18 | meta type role (B1) |
  | Figure strip max width | 920px | none | none (spans the grid) | B6 "the glass figure strip spans the grid" |
  | Tab with a count (`.b-seg` item) | grid, no gap | flex, 6px gap | inline-flex, 6px gap | B6 "counts on tabs are a small pill beside the label" |
  | Cards' bottom padding (`.b-stack`) | 24px | 32px | 24px | Owner value |
  | Hero row top padding (`.b-hrow`, `.b-hpad`) | 20px | 18px | 20px | Owner value |
  | Tabs' top margin (`.b-seg`) | 22px | 20px | 22px | Owner value |
  | Tab item padding | 0 16px | 0 18px | 0 16px | Owner value |
  | Tab item size | 14px | 14.5px | 14px | Owner value |
  | Eyebrow bottom margin | 0 | 2px | 0 | Owner value |
  | Sub-line top margin | 2px | 3px | 2px | Owner value |
  | Figure's small unit (`.b-live__v small`) | 14px | 15px | 14px | Owner value |
  | Back link on the screen | hidden (Home, Things to do are root pages) | shown on pushed pages | unchanged | not a conflict: root pages have no way back |
- **Folded and split (NV-235).** Same-file duplicates folded into the declaration that won (25 declarations in the B files (for example Owner desktop Home's max width 1104px, then 1152px, now 1152px once), 5 in
  `corp-shell.css`, 7 in `auth-b.css`). 24 selector branches
  that nested `:has()` inside `:has()` (never valid, so they never matched) were removed from `owner-b-pages.css`: its
  "teal runs on under the hero" rules were 3,040–3,050 characters and are now about 1,100; selector lists over 400 characters
  were split into one rule per selector (each keeps its own specificity). Note for a later round: those dead branches meant
  the teal never ran under a card wrapped in a `div`, `section`, `form` or `.wc-content`; reviving it is a visible change.
- **What Direction B still takes from the older stylesheets (NV-236 audit).** `data-nv-clean` stays on Owner and Manager:
  removing it changes 280–1,630 elements on every Owner page checked. Direction B depends on:
  - tokens declared under `[data-nv-clean]` in `premium-clean-manager.css` (`--cm-tint`, `--cm-tint-press`, `--cm-label`,
    `--cm-label-2/3`, `--cm-sep`, `--cm-fill`, `--cm-grouped`, `--cm-sys`, `--cm-green/amber/orange/red`, `--nv-accent`,
    `--nv-accent-strong/-hover`, `--font-family-apple`), read by Corp and B rules through `var()`;
  - the Clean Manager schedule grid (`clean-manager/schedule.css`, `schedule/schedule-corp.css`: `.cm-block`, `.cm-add`, the
    week table cells), Timecards, Insights, Notifications and Updates layouts, all scoped to `[data-nv-clean]`;
  - type and spacing for shared rows and times (`.c-row__title`, `.c-time`, `.c-ampm`, `.c-num`), the sidebar (`.nav-link`,
    `.nav-label`, `.nav-icon`), the finder options and the account menu items, and `.sr-only`;
  - `portal-premium.css` and `globals.css` for the shell grid, base type and the legacy page components B restyles.
  Retiring them is page-by-page work: move each dependency into `b-tokens.css` or an `nv-b` rule, then check the page with
  the computed-style comparison before dropping the older rule. Don't delete the large files wholesale.


## Closing pass F3 (review, Nov 10, 2026)
Source: `docs/product/review-2026-11-10/` (closing F3). Presentation only; reads, handlers, authorization and contracts are
unchanged. New `!important` rules are in `@layer nv-b`; the F3 rules are at the end of `b-foundation.css`.
- **Schedule week grid (NV-044, NV-087).** The person column is 200px on a desktop grid (B5) and 148px when the grid card is
  under 820px wide (tablets, B6), where long times take two lines. A table cell ignores `min-width`, so both are widths.
  The three-chip legend sits inside the card's top-right corner on the "Covered this week" line.
- **Route errors (NV-090).** A schedule route error is a white note under the band (red warning in a tinted circle, the
  message, Dismiss, which drops `?error`), above the grid; never a pink banner inside the band.
- **Glass on the band:** Notifications' All / Unread (tablets and desktop), Clocker PINs' search and filter (every width),
  and Hours this week's week stepper (phones) join the band like Team's search and Updates' tabs.
- **One menu (NV-219)** on tablets and desktop: white, 16px corners, the popover elevation, 6px in, 44px items with 8px
  corners; a chosen option's check trails its label. **One panel header (NV-221)** for every role: title 20/26 700 at the
  left, Done a teal text button with a 44px target. An inspector panel leaves by fading 150ms while moving 12px right, and
  the page re-flows after (NV-251).
- **Tokens (NV-229, partly):** in the Direction B files a colour literal that equals a `--b-*` value is written as the token.
  Teal glows are `--b-elev-glow`; disabled controls use the one pair; empty-state titles are 16/22 600 and sheet and dialog
  titles 20/26 700; row hovers are `--b-hover` inside `@media (hover: hover)`.
- **Bands (NV-115, partly):** sign-in and the 404 band read `--b-band`; the Clocker keeps its approved band glow (round 2) until Jose decides. The phone hero keeps its 180deg
  piece-by-piece gradient and the desktop band its solid top under the flat top bar, so the pieces meet without a seam.
- **Small rules:** the Settings hub starts 24px under the band and ends on Home's right edge; tabbed Payroll pages have no
  back link on tablets and desktop; payroll money is ink 600 and a replaced payroll nests under its correction on every
  width; Availability's Save appears once something changed; Time's Right now is the first cell on desktop; Update detail's
  title is in the phone band; the Branding preview's tag sits inside the preview.

## Fix pass F5 (review, Nov 11, 2026)
Source: `docs/product/review-2026-11-10/` (NV-074, NV-170, NV-103, NV-012, NV-011). Presentation and client code only; reads,
handlers, authorization and contracts are unchanged. The new rules are at the end of `b-foundation.css`.
- **Loading placeholder (NV-074).** The access check (`ScopedReadFrame`) and a tab tap's `loading.tsx` (`CorpSkeleton`) draw one
  Direction B placeholder, `BLoadingScreen` in the kit: the band, a title bar and two 22px cards of #ECEEEF bars, never the retired
  white header. Its band is each main tab's loaded height (`--b-ph-band`, keyed by role and by the sidebar entry that is the current
  page): Owner and Manager Home, Schedule, Time, Payroll and Team; Employee and Lead Home, Schedule, Time, Pay and Requests. An
  Employee or Lead screen whose first card is still loading keeps the same height. Tablets and desktop draw it too (it is treated
  like Home's wide B screen). Other routes get the band at its default height. Verified Nov 11 at 390 and 1440 with the access check
  held 1.6 s (Owner, Manager) and a tab tap over a throttled connection (`loading.tsx`, every role): the band's bottom moved 0px
  between placeholder and page on all ten tabs. The placeholder band is teal; Payroll's loaded band is its darker green.
- **Sidebar and rail focus (NV-170).** On tablets and desktop an entry's focus ring is its 2px inset teal edge, drawn above its count
  badge; the tablet rail's column is 48px, like its entries, so nothing clips the ring.
- **One segmented control (NV-103).** On the band (glass) and on white: a 44px pill track 4px in, 36px pill items (the 44px hit area
  is the track), 14/600 labels, 16px item padding on tablets and desktop, and a 20px count pill of 12/700 beside the label (the
  label's colour at 16%, teal on the white thumb, amber for For you). Tokens `--b-seg-*` in `b-tokens.css`; the older B rules read
  them. Team's filters are this control on white. Underline tabs inside a card (Timecards' All / In progress) stay. Phone tracks
  keep equal columns, and a phone track with three or more items keeps its narrower type. On narrow phones (320–359px) a track of
  three or more items takes 12.5px labels and an 18px count pill (11/700, 4px in and 4px from its label), and, unless its thumb
  slides (`data-slide`, whose position assumes equal columns), sizes each item to its label plus an equal share of the rest, so
  Things to do's four filters fit their track and Insights' "This week" isn't clipped. Updates' filter on tablets and desktop sits
  on the band like Notifications' (it sat on the canvas with white labels): the band rule reads its depth from `--b-band-below`
  (28px unless a page sets it; Updates 128px), and the grey on-white track rule skips it.
- **Notifications "didn't load" in the harness (NV-012).** Not a client race: the first read fires about a second after load and
  answers 200. The Owner and Manager notifications read takes 5–6 s in the dev harness (Employee: 1–2 s), so the 15 s private-read
  window, less two round trips, expires before the renewal lands; the controller then drops the data on purpose. Nothing changed.
  Re-checked Nov 11 (fictional data, 1440): the Owner's page and bell reads answered 200 in 5.6–6.1 s; rows showed at about 8 s and
  "Notifications didn't load / Try again." at 11–12 s, before the renewal could land. The Employee's reads answered in 0.5–0.8 s and
  stayed. The 15 s window is a privacy rule and stays.
- **Desktop More (NV-011).** Every page a phone's More reaches is on tablets and desktop in the sidebar (its More group), the account
  menu, or one step away on the page that holds it (D3): a Manager's Scheduling rules in Schedule's menu, an Employee's Availability
  on Schedule. An Employee's or Lead's account menu also has Privacy and terms, with Help, as on the phone's More.
