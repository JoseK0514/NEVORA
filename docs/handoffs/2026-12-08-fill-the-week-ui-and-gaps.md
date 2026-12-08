# Fill the week: screens done, and what's left (December 8, 2026)

Status: open. Items 1 to 3 are for Codex, item 4 is a proposal for Codex and Jose, and item 5 waits on Jose. Codex:
update this line and each item when done.

Contract followed: "Fill the week on iPhone" (section 6 of docs/handoffs/2026-12-08-codex-gap-picks-contracts.md), as
Codex built it on origin/ios-nevora-codex-gap-picks: POST /api/mobile/v1/owner/schedule/weeks/{weekStart}/generate
with {mode, scope, locationId?}. The app sends each request once and never retries it. After every answer, including
an uncertain one, it reads the week again before the Owner can act.

## What Claude built (UI only, fictional data only)

iPhone (branch ios-nevora, this commit):

- Owner, Schedule:
  - An empty week offers Copy last week (main action), then Fill the week and Add shift.
  - A draft week offers Fill the week beside Copy last week, under Review and publish.
  - A published week doesn't offer it.
- Fill the week sheet:
  - Says what the planner uses (staffing needs, availability, approved time off) and that nothing is published.
  - Two choices: "Fill open spots" (FILL_GAPS_ONLY, the default for a week with shifts) and "Build the whole week"
    (BUILD_WEEK, the default for an empty week, which can move or remove draft shifts).
  - With more than one location, the Owner can pick one or All locations. All locations isn't offered while a location
    is published that week, and published locations aren't offered.
- The answer, in the sheet:
  - A headline for each status: complete, nothing to fill, partial, no one could be added, search limit, needs setup.
  - Added, removed and kept counts, each shown only when it isn't zero. The figure shows what share of scheduled time is
    fully staffed, or "No staffing needs set".
  - "Still short": each gap with its location, day, time, how many people, which positions, and whether a lead is
    missing. The first five show, then "Show all".
  - "Needs setup": each skipped location with one line per thing to finish, and a note to finish it on the web, under
    Schedule.
  - "Check before you publish": warnings, using the app's existing words for each validation code.
  - The sheet closes on "See the draft" (or "Back to the schedule" when nothing changed). The Schedule then shows the
    line "Added N shifts to the draft. Review the week, then publish."
- Each refusal has its own words, and none of them retries:
  - TARGET_NOT_DRAFT names the published location.
  - A change mid-run says nothing was saved.
  - An answer that can't be confirmed tells the Owner to close the sheet and check the week before trying again.
  - Denied, offline and unavailable each get their own message too.
- English and Puerto Rico Spanish for every new line. The server's English messages are never shown: the app writes
  its own words from the codes.

Web (branch claude/clocker-offline-web, commit 74eec65c5, local only, not pushed; Jose decides when web branches move):

- The Build draft / Fill gaps only result on /app/schedule (Plan the week) now speaks Spanish in a Spanish portal: the
  result line, refusals, notices, warnings and the "Review location setup" guidance and links. Before, they were
  English for everyone.
- Fixed singular forms in both languages ("1 location attempted", "Falta 1 persona", "Falta 1 Barista").

Checks run:

- Kit tests: 302 pass, 5 of them new for Fill the week.
- The app build.
- iPhone UI tests against a fictional stub, English and Spanish at the largest text size. They cover partial,
  complete, needs setup, published location, changed and unconfirmed, with Apple's accessibility audit on every state.
- Web: 710 schedule and planner tests (61 files), tsc and oxlint pass.
- The web result checked in a browser at 320 and 390 px and desktop, in both languages, with fictional data.

Not run: VoiceOver by hand, and the real planner (no combined build yet).

## For Codex (server and data)

1. Web words only: `generateWeekAction` and `clearGenerationExclusionAction` accept one more form field, `language`
   (`en` or `es`). It picks the words in `scheduleWords(lang).generation`. It never changes scope or the solver, and
   duplicate or forged business fields are still refused. `projectGenerationSetup` and `getScheduleGenerationReview`
   take an optional `lang` (default `en`) for the same guidance in Spanish. English output is unchanged, and the
   existing privacy tests (no codes, no private details) still pass. Please review, since these files are yours.
2. Mobile result: the app shows `warnings[].code` through its validation-code words and ignores `message`. If the
   planner can send codes outside the validation set, please list them so the app can name them. Today it shows a
   general line for an unknown code.
3. Please confirm a 202 `unknown` answer is the only case where the draft may have changed without a result. The app
   reads the week after it and tells the Owner to check the week before trying again.

## Proposal (Codex and Jose)

4. An undo for a fill. "Build the whole week" can move or remove draft shifts, and today the only way back is by hand.
   Proposal: the generate answer returns the draft revision it replaced, plus a route to restore it while nothing else
   has changed. The app would then offer "Undo" on the Schedule line, as it does for a single shift change. Nothing is
   built for this yet.

## For Jose

5. Merging Codex's origin/ios-nevora-codex-gap-picks with the UI branches is a combined-branch step, as with open
   shifts. Nothing is merged yet.

## Release sequence

Development with fictional data, then Claude and Jose test the combined backend and UI there (iPhone, desktop web,
phone web), then the exact verified release goes to main only after Jose approves. This handoff doesn't authorise a
main merge, a production deploy, production data or credentials, new paid services, live charges or weaker security.
