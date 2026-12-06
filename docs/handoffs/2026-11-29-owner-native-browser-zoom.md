# Owner native browser zoom — local acceptance

This follow-up closes the native-browser zoom gap for the six requested English Owner routes. It does not replace the separately labelled Spanish/root-font stress evidence or claim physical-device acceptance.

Environment: existing fictional Owner at loopback 57010. Source heads recorded by batches: 971cb787055be6762cbd207abe72caa0bbedb17e. Eight relevant source files matched the preview hashes in `source-files.json`; no application code changed during this lane. No customer writes, saved preference changes, hosted access, notifications or new infrastructure.

## Native zoom proof

Used Playwright’s bundled full Chromium 151.0.7922.34, headless, in disposable isolated persistent profiles with a local Manifest V3 extension. The extension calls `chrome.tabs.setZoom(tabId,2)` and verifies `getZoom(tabId)===2` on every route. No document font-size, CSSzoom, transform, device-emulation scale, or pinch zoom was applied.

The probe records 1440→720 innerWidth, devicePixelRatio 1→2 and unchanged 16px root font. Browser viewports 1440×1200 and 780×1200 therefore produced 720×600 and 390×600 CSS viewports at 200%. Choosing the second window size is responsive-width coverage; the zoom itself is genuine browser page zoom. Headless Chromium does not establish OS accessibility text settings, Safari/iOS behavior or physical-display usability.

The supported method is documented by [Playwright’s extension guide](https://playwright.dev/docs/chrome-extensions) and [Chrome’s tabs zoom API](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-setZoom). All contexts closed and their temporary profiles were deleted; each report records both facts. Browser-local fictional session cookies were never printed or retained in the evidence profile.

## Actual rendered outcomes

| Route/task | Widths at 200% | Observable result |
| --- | --- | --- |
| `/app` Home | 720/390 CSS px | Clocked in, Missed, Open shifts and Things to do actions readable; counters and labels fit. First six keyboard targets stay within viewport. |
| `/app/schedule?week=2026-11-23&location=loc-1` + More | 720/390 | All six menu action labels complete. Enter opens, Tab stays inside, Escape returns to More at both widths. Add shift, location and week navigation have accessible names. |
| `/app/payroll/issued` + optional metadata expanded | 720/390 | Form/confirmation/share labels remain within card; original-PDF download accessible. Fields have accessible labels; native date widgets expose multiple keyboard stops. No upload was performed. |
| `/app/availability?week=2026-11-23` | 720/390 | All people/Not sent/Sent filters readable, location and previous/next week arrows named; Deadline and return controls keyboard reachable. |
| `/app/timecards` | 720/390 | Recorded/Approved/Attention values and units readable. At 390px two long employee names are visually ellipsized; both full names remain in their accessible button names. This existing abbreviation is recorded, not mistaken for lost action text. |
| `/app/settings` | 720/390 | Company profile, Locations, Branding, Features and team terms, Company policies and other captured links retain complete labels and distinct arrows. First six keyboard stops are visible. |

Across 12 route visits and 16 captured states, native zoom was 2 throughout and document width equalled the effective viewport. No page-wide horizontal scrolling or clipped action text was found by the rendered main/popover text-range checks. There were 72 recorded Tab stops; all remained within the viewport. Full accessibility snapshots retain names and roles; this is a bounded keyboard sample, not an exhaustive screen-reader or WCAG certification. Narrow native screenshots of all six surfaces and the 720px menu were visually inspected.

No product fix was justified by this native-zoom pass. Earlier forced-text stress candidates did not reproduce as action-label clipping on these English native-page-zoom routes.

## Evidence and harness corrections

External directory: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/live-owner-review/owner-audit/native-zoom`.

Invocation, one bounded three-route process at a time:

`python3 .../owner-audit/one-browser.py node .../native-zoom/check.cjs <1440|780> <0|1>`

- `probe.json`: independent before/after zoom proof.
- `1440-0.json`, `1440-1.json`, `780-0.json`, `780-1.json`: exact routes, native zoom proof, text, control geometry, keyboard observations, cleanup and source head.
- Corresponding `.aria.txt`: accessible labels and roles.
- `<width>-<route>.png` and `*-bottom.png`: final native viewport captures, saved with CDP `Page.captureScreenshot`, actual raster widths 1440/780. These are viewport top/bottom images, not stitched full-page claims.
- `1440-0-harness-failure.json`: initial evidence collector forgot to await a popover count and waited on a closed popover; corrected and the full batch rerun. Not an application failure.
- `invalid-fullpage-capture/`: retained invalid Playwright fullPage screenshots. Under native zoom that capture path clipped the raster to CSS width. They are excluded from visual conclusions. Final native viewport screenshots corrected the capture boundary without changing application layout.
- `.omo/evidence/native-zoom/`: copied scripts, final JSON receipts and this handoff.

No UI changes or new Rams review were needed in this read-only follow-up. The earlier UI-change Rams quota limitation remains accurately recorded in the large-text handoff.
