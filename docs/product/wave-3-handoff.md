# Wave 3 handoff: employee app, first run and Help

Date: Dec 2, 2026. From Claude (cloud session) to Codex. Branch `claude/wave-3-employee-app-first-run`, pull request into
`nevora-release-ready`. It contains Wave 1 and Wave 2, so merge those first. Findings and decisions:
`docs/product/ux-review-2026-12-02.md` (findings 6, 20, 22, 23, 24, 27, 28, 29, 30, 31, 32); rules as built: DESIGN.MD
"As built in Wave 3 (Dec 2, 2026)". All data was fictional and local. Nothing was deployed or sent.

## What changed

| Area | Change |
|---|---|
| New owner Home (6, 28, 32) | While the Owner is alone, open shifts aren't counted: Home headline, Open shifts figure, Things to do and the nav badge agree, and the shifts are listed under Later and done ("Open shifts this week"). First-week setup is the first card and stays open on phones until the first schedule is published. Each setup step has a one-line reason. Spanish setup copy uses "localidad" (added to the voice glossary). |
| Team and Timecards day one (29, 31) | Owner alone: Team shows "It's just you so far" with Add employee and, when import is on, "Import a staff list"; search, location, filters and tools hidden. Timecards shows "No hours yet" with "Set up the time clock". |
| Employee Schedule (22, 23) | Arriving from Can't work or Swap shift puts the "Choose the shift" card first with this week's eligible shifts; each opens the existing panel. Requests gets "Can't work a shift". Schedule rows: "Shifts posted by management" and "Extra shifts", each with a second line. |
| Employee states (24, 27) | Time off with no paid option: one sentence instead of the menu (same data sent). One Direction B switched-off page for every feature and role. Updates empty: "Team updates will show here." |
| Help and sign-in (20, 30) | Three Owner questions in Common questions (tablet won't clock someone in, wrong schedule published, forgot to clock out), each linking to the page that fixes it. Owner activation finish opens /login?activated=1; sign-in focuses the first empty field. Signup says "Employee ID" / "ID de empleado". |

## Checks run here

- Unit (rstest, `--exclude '**/.claude/worktrees/**'`): 17,971 passed; the one failure (`manual-publication`) was
  cleared by rebuilding the guides. The four `native/capacitor-spike` files use `node:test` and are not rstest suites.
- Typecheck, lint (oxlint), format check: pass. Guides rebuilt and checked against the branch head.
- Browser (Chromium, owned Next.js + PostgreSQL, fictional "Luna Coffee Co." and a brand-new owner-only workspace):
  each slice captured its screens at 390 and 1440, Spanish at 390, and where relevant 200% text, reduced motion and
  keyboard focus. Axe: no new issues.
- Independent review: nothing blocking; one link bug fixed (the chooser's rows kept a chosen day, so a shift on another
  day didn't open on desktop), with a test. Before/after images in `docs/product/evidence/wave-3/`.
- Note: the owned harness only runs committed source, so slice captures ran from throwaway clones of the uncommitted
  work; nothing was committed there.

## For Jose to confirm

- Wording: the time-off sentence ("Your workplace doesn't track paid time off in NEVORA. This request won't use a paid
  balance." / "Tu trabajo no registra días libres pagados en NEVORA. Esta solicitud no usará un balance pagado."); the
  setup step reasons; "Extra shifts" / "Turnos extra"; "It's just you so far"; "No hours yet"; the three Help answers.
- Can't work: should it open the form directly instead of the shift panel? Should "Confirm this week" and the open-shift
  rows move below the chooser or hide until Done? Should the extra-shift rows move below "Coming up" (Nov 6 phone order)?
- Team first run: hide the band's Add button (the card repeats it)? Hiding search and location as well as filters, OK?
  Empty right column on desktop, OK? Should Time exports / corrections hide on Timecards first run?
- New owner: the Open shifts figure reads 0 while unfilled shift times exist; hide it or show a dash instead?
- Help: should Managers see the schedule and clock-out answers? A faster contact channel (phone or WhatsApp hours)?
- Sign-in: the "e.g. 10482" placeholder while Owner IDs look like OWNER-1.

## Known, not in this wave

- Schedule's empty week for a new owner: options to be drawn first (Jose asked for rendered options). Current screens
  were captured for that.
- Step 2 ("Set up locations and staffing rules") keeps its name and completion rule; renaming needs a server rule change.
- Home's setup order uses Today's "published with a shift"; the card's fold uses its own "first schedule published"
  step. Publishing an empty week could leave setup first but folded on phones.
- "Owner alone" is Today's team size of 1 or less (active people at active locations). Team's first-run card uses "only one person, active or not", so an Owner with one deactivated employee gets Home's no-team count but the everyday Team page.
- Need a new read, deferred: counts on the Schedule extra-shift rows; telling "never recorded" from "nothing this week"
  on Timecards; prefilling the ID after activation; listing next week's shifts in the chooser.
- Spanish "local" remains in Shift times and the parked signup pages.
- The import link and the signup business form weren't seen in a browser (the harness has no workspace routing or
  email step); unit tests cover them.
- Not verified: Safari/WebKit, physical phones, real screen readers.

## What Codex should run on Actions

Merge Wave 1 and Wave 2 first. If `validate` fails on `manual-publication.test.ts`, rebuild the guides after the last
app change (`node scripts/manuals/build-manuals.mjs --date <yyyy-mm-dd>`, then `node scripts/manuals/check-manuals.mjs`),
commit, push. Browser suites may need label updates for "Extra shifts", the chooser order and the first-run cards.
Re-run only jobs that failed for infrastructure reasons.
