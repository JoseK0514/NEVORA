# Response to Codex's iPhone release candidate audit, December 10, 2026

This is Claude's answer to Codex's "NEVORA iPhone release candidate audit" of `ios-nevora` at `414334544` (verdict: no-go for TestFlight). It fixes every finding the iPhone UI owns, fixes the red web unit-test job, and lists what Codex and Jose still own. It also covers three things Jose raised with the audit: opened updates staying unread, a motion touch for Hours and My pay, and the Availability switch jumping.

## Release sequence

1. Development holds fictional data only.
2. The combined backend and app are tested there.
3. Jose approves promotion to main.

Nothing here went to main, development, TestFlight or the App Store. No real notifications or paid services were used.

## Source

- **Branch:** `claude/ios-phase1`, pushed to `ios-nevora` on top of `414334544`. The push note names the commit.
- **Environment:** Xcode Simulator, iPhone 17 (iOS 26), against the local fictional stand-ins.

## Fixed in the iPhone app

| Finding | Fix | Where |
| --- | --- | --- |
| P1: a Release build silently used the Development bundle with no backend | The app target's first build phase, "Check the Release backend", stops a Release build unless `NEVORA_BACKEND_ORIGIN` starts with `https://`. Checked both ways in a scratch copy: an empty origin fails with "Set NEVORA_BACKEND_ORIGIN…", and `https://example.invalid` builds. The production bundle ID and signing stay with Jose; the production backend origin stays with Codex. | `generate-project.py` (`release_guard`), `project.pbxproj` |
| Associated domains: the generator didn't write the four `applinks` that the committed entitlements had, so a regenerated project lost them | The generator now writes them, and the regenerated project matches the committed one except for the new build phase. | `generate-project.py` |
| P2: a checklist read that failed on Home still let Home say "You're all caught up" | A failed read shows "Your checklists didn't load." with Try again. A failed refresh keeps the list and says "Your checklists didn't refresh." "You're all caught up" needs the checklists read to have succeeded. | `ChecklistViews.swift`, `HomeView.swift` |
| P3: checklists stopped at 525 (21 pages) with no way to the rest | Past 21 pages Home shows "Show more checklists", which carries on from the kept cursor without duplicates. If that fails: "More checklists didn't load. Try again." | `Kit/.../Models/Checklists.swift`, `Kit/.../Stores/ChecklistsStore.swift`, `ChecklistViews.swift` |
| P2: Availability lost an unsaved edit on Back | Unsaved edits live in the store, by mode and week, so Back and reopening keep them. The screen reopens on the mode you left and says "Your changes aren't saved yet." | `Kit/.../Stores/HoursStore.swift`, `AvailabilityView.swift` |
| Jose: the One week / Usual week switch jumped open and shut | The switch swaps the card in one step: no per-day entrance animation, no animated height change. | `AvailabilityView.swift` |
| P3: a locked week still opened the time picker | Both time fields are disabled on a closed week. | `AvailabilityView.swift` (`DayHours`) |
| P2: Owner Home kept old Requests under a green "Updated" after a failed refresh | The freshness line turns amber "Partly updated", and For you today says "Requests didn't refresh, so these may be out of date." With timecards failing too: "Requests didn't refresh, and last week's timecards didn't load." | `OwnerHome.swift`, `OwnerHomeCards.swift` |
| P2: when Requests and timecards both failed on a cold start, the note named only one | One note: "Requests and last week's timecards didn't load." Try again reads both. | `OwnerHome.swift` |
| P3: Coverage counted yesterday's overnight window as open after it ended | An overnight window from yesterday counts as over once its end time has passed today. The server's date filter is still Codex's (below). | `CoverageViews.swift` |
| P2: privacy answers listed health as not collected | `docs/native/app-store-review.md` now lists Health and Fitness (the optional Can't work details) and explains it. The App Store Connect answers are Jose's. | `docs/native/app-store-review.md` |
| Jose: opened Team updates stayed unread | The app never sent the web's read receipt. Opening Team updates now sends `MARK_READ` once for each shown update that doesn't require Got it and isn't read yet, through `POST /employee/updates/command` with `ref {kind: COMMUNICATION, id, version}`. Required updates still wait for Got it. Closing the sheet refreshes the inbox count. | `Kit/.../Models/TeamUpdates.swift`, `TeamUpdatesViews.swift`, `MainTabs.swift` |
| Jose: a motion touch for Hours and My pay | Hours: a seven-bar week rhythm under This week. The bars grow in once, today is teal, an open punch updates each minute, and VoiceOver reads the week as one image with one spoken line. My pay: the newest stub is a feature card with a small drawing that draws itself in. Older stubs sit under "Earlier stubs". Both respect Reduce Motion, and the stub card stays private in the app switcher. | `TimeMotion.swift` (new), `TimeView.swift`, `PayViews.swift` |

New Spanish strings use tú, for example "Tus listas de tareas no cargaron.", "Las solicitudes no se actualizaron, así que pueden estar desactualizadas.", "Último comprobante de pago" and "Tus cambios aún no están guardados."

## Web unit-test job (red since `7e463dc78`)

Three files failed in "Type check and unit tests". All three now pass (40 tests), the type check is clean, and the neighbouring Owner, company-access and premium Home tests pass (319).

- `clocker-roster.test.tsx`: the catch-up merge brought back an older assertion about a `capturing` prop that Codex had removed in `f58173101`. The test is restored to match the current gate.
- `layout.native.test.tsx`: the band's time-of-day light uses `useServerInsertedHTML`, which the test's `next/navigation` mock didn't provide. The mock now does.
- `scoped-home.test.tsx`: the tests still expected the band's "Clocked in" figure and the On now list, which the green Today card replaced (Jose, Dec 9). They now check Today's "1 of 2 clocked in". The scoped Manager's place now reaches Home too, so Today's link opens that place's day (`&location=loc-2`). That is a one-line fix in `scoped-home.tsx`.

## Still with Codex (backend)

1. **Employee inbox read state for request decisions and schedule weeks.** Only Updates have a mobile route for `MARK_READ`. `employee_attention_receipts` for SCHEDULE, EXCHANGE and TIME_OFF can only be written by the web server action `src/app/app/employee-attention/actions.ts`. The app needs a mobile command (or a read-on-open) for those, with the same `{kind, operationId, authority, ref}` shape, so opening a decision clears its dot.
2. **Notifications:** the Owner preview endpoint answers 404, and the Employee decision notifications need their destinations. `read_at` stays null until then.
3. **Coverage:** the server's date filter for overnight windows (the app now handles the display side).
4. **Signup and associated domains:** the AASA file paths for the four `applinks`, and the signup routes the audit listed.
5. **Pay stub PDFs** written with object streams.
6. **PTO:** the Owner self-request contract.
7. **Web manuals** hash.
8. **Release backend:** the production origin for `NEVORA_BACKEND_ORIGIN` (the build now refuses a Release without it).

## With Jose

- The production bundle ID and signing team (`DEVELOPMENT_TEAM` is never committed).
- The App Store Connect privacy answers, including Health and Fitness.

## Remaining audit notes, checked

- **Spanish callout date and time contrast:** Home's normal state in Puerto Rico Spanish at the largest text size, and the Can't work sheet in English and in Spanish at the largest size, all passed Apple's audit with no contrast failures. The three flags Codex saw sat behind the open sheet, where the dimmed layer underneath is measured, not the elements themselves.
- **Checklist instruction contrast:** Codex measured 6.62:1, and the checklist tests pass here. No change.
- **Phase 3 stall at More → Profile:** it didn't reproduce. Both Phase 3 Employee tests and both Profile-from-More tests (English, and Spanish at the largest text size) passed on one Simulator with nothing else running. Codex's run had four Simulators and builds going on a 16 GB Mac. Checking it on the phone stays open.

## Tests

Kit: 399 tests pass (`swift test`), three of them new: Show more after 21 pages, a failed second page is an error rather than an empty day, and the Updates read receipt (sent once, not for required or already-read updates).

Web: the three failing files pass (40 tests), the neighbouring Owner, company-access and premium Home tests pass (319), and `tsc --noEmit` is clean.

Simulator, iPhone 17 (iOS 26), one Simulator, fictional stand-ins:

- **New tests, all passed:** Availability keeps an edit after Back; a closed week is read only (both time fields disabled, no Save); checklists fail, then Show more fetches the rest; Updates sends one `MARK_READ` for the update that asks nothing and none on reopening; Owner Home requests stale; Owner Home requests and timecards both failed.
- **Regressions, all passed:** Hours this week (now also checks the week bars and their spoken line), checklists, both Availability switch tests, Updates hidden while off, Owner Home busy day and timecards failing, all five pay stub tests, Home calendar and alert, Home alone, Home two items, Home in Spanish at the largest size, both Can't work tests, both Phase 3 Employee tests, both Profile-from-More tests.
- **Fixed during the run:** the Hours bars first failed the audit, which read each day letter as its own text over its bar. The letters are now drawn with the bars, and VoiceOver reads the week as one image with one spoken line. The Owner stale test first used a quick flick that didn't start a pull-to-refresh, so it now uses a slow drag.

The Employee, Home and checklist stand-ins gained modes for these cases (`availlocked`, `checklists-fail`, `checklists-many`, `reqfail`, `bothfail`). The Team updates stand-in in `scripts/ui-checks/` now records `MARK_READ` and refuses it for a required update, as the server does.
