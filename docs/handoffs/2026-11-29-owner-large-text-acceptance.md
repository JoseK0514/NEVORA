# Owner large-text acceptance — local candidate

Owner: hours. Source change: `e37f2744b`. Development acceptance only; no deployment or production authorization. Read-only fictional Owner contexts on `http://127.0.0.1:57010`, serialized through `owner-audit/one-browser.py`. Spanish language hints existed only in those disposable contexts.

## Verified fix

Schedule More action names were explicitly truncated by `src/app/app/schedule/schedule-corp.css`. At 390px with root font 200%, the visible English label was “Review published sch…”. Spanish “Turnos disponibles publicados” and “Revisar el horario publicado” also clipped. The scoped change allows wrapping and gives More actions 48px minimum height plus vertical padding; it preserves native popover behavior, routing and location selection.

`npm test -- src/components/action-menu.test.tsx` ran 25 tests across 4 matched files: the new assertion failed on the old rule and all 25 passed after the fix. Browser `menu-check.cjs before|after` covered EN/ES at390×1000 and1440×1000. All four final cells show complete text, 56px single-line/96px wrapped rows, Tab within the menu and Escape returning to More. Final geometry waits for opening animations; initial desktop geometry captured during animation is not used as a settled target-size finding. The Spanish phone after screenshot was visually inspected.

## Scope and method limits

The broad matrix includes 48 captured states: Home, Schedule, open Schedule More, More navigation, Availability, Requests hub, Time-off requests, Timecards, Team, Settings, issued-statement form and optional metadata expanded; each in EN/ES at390×844 and1440×1000. Exact rendered text, controls, rectangles, computed fonts, routes and screenshots are retained per state in JSON. There was no document-wide horizontal overflow in these 48 states; this does **not** mean all text fits its own control.

| Method | What was exercised | What it cannot establish |
| --- | --- | --- |
| Root font 200% | Browser renders rem text at twice the root size; exact before/after font sizes retained. Confirms the menu issue and fix. | Pixel/clamped text may not double. This is CSS simulation, not a native browser text-size setting. |
| Computed-font2× stress | Every HTML element’s computed text size and numeric line-height doubled with browser-local inline styles; viewport unchanged. All 48 states captured. | Overrides responsive typography and can create artificial overflow; raw candidates are not native-zoom failures. |
| Native browser/physical device zoom | Not exercised in this pass. | No WCAG conformance or native-device200% certification is claimed. |

Initial desktop English Timecards hit a 45s network-idle timeout after its load event. The complete three-route batch was rerun successfully; the initial receipt remains separately retained. No cause or product regression is inferred from that timeout.

## Findings and disposition

| Surface | Observable | Disposition |
| --- | --- | --- |
| Schedule More | EN/ES labels visually ellipsized under root200%; explicit nowrap/ellipsis source rule. | Fixed and four-cell browser verified. |
| Home | Under root200%, chart times remain 12px and mobile nav labels grow 10.5→13px, not2×. Forced-text stress overflows compact counters/quick actions. | Record method limitation; do not broadly rewrite typography from synthetic stress alone. Native text zoom still needs separate qualification. |
| Availability/Time-off | Synthetic2× produces filter-label overflow (e.g. “Todo el equipo”, “En espera”) and some action overflow. | Follow-up candidate, not native-zoom failure. Raw text and rectangles retained. |
| Shared desktop shell | Synthetic2× creates account-name/caret overlap and clips long Spanish sidebar labels. | Follow-up candidate; no global CSS change in this bounded lane. |
| Requests/Team/Settings | Synthetic2× produces some row-description/caret intersections and long-label clipping. | Preserve exact route evidence; no blanket readability pass claimed. |
| Timecards | Synthetic2× desktop status/value clipping; phone English has no additional main-content clipping candidate. | No formula/workflow change; native resize follow-up remains. |
| Statement form | Synthetic2× phone screenshot visibly clips the fieldset’s right edge, helper/confirmation and submit text. | Also reproduced under root font 200% at390px. Direct issued-statements.tsx uses c-pay__fieldset but omits the existing payroll-corp.css import (siblings import it); that stylesheet already defines min-width:0 and border0. Escalated for coordination; no additional app edit in this commit. |
| More separators/closed estimate detail | Decorative dots and previously closed-details text produced scanner candidates. | Not treated as actionable text loss; closed details excluded in later scan. |

Rams quick_review was attempted with via=rules context; it returned `ran:false` because the workspace review credits were exhausted. No subscription or paid review was started. This is an open review limitation, not a pass.

## Reproduction and artifacts

Evidence directory: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/live-owner-review/owner-audit/large-text-final`.

Run each browser command through `python3 .../owner-audit/one-browser.py node .../large-text-final/<script>`:

- `menu-check.cjs before|after`: four menu cells; `before-menu.json`, `after-menu.json`, cropped menu PNGs.
- `scan.cjs <390|1440> <en|es> <0|1|2|3> text`: broad synthetic matrix; `matrix.json` indexes all 48 states and screenshot paths.
- `scan.cjs ... root`: separate root-font measurement where recorded; never substitute for native zoom.
- `menu-red.log`, `menu-green.log`: focused regression results.
- `text-en-1440-2-initial.json`, `text-en-1440-2-retry.log`: retained timeout and successful rerun.
- `.omo/evidence/large-text-final/`: local receipt, copied scripts, matrix, unit results and menu geometry.

No customer writes, notification sends, saved language changes or hosted access claims. No further application edits planned from this acceptance lane; final manual regeneration may bind the new source hash once other owners finish.
