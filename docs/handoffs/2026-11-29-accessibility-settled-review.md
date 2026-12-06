# Settled Owner accessibility review

Local fictional QA only; no product changes were justified by these repeat checks. No production writes, real deliveries, branch changes or paid scans. This follows the search/timecard handoff in `2026-11-29-search-notifications-timecard-attention.md`.

Evidence root: `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/accessibility-settled`.

## Observed outcomes

Ten actual Chromium cells were repeated on the shared owned app57010 through the serialized browser queue: Team, Pay statements, Updates, New update and Time off requests, each at1440×1000 and390×1000. Reduced motion was enabled. Each repeat waited for actual route content, `document.fonts.ready` and completion/cancellation of finite animations before axe. Nine cells had zero WCAG2A/AA/2.1AA axe violations in main content. All ten had zero page errors. Twelve Tab presses per cell captured focus targets and outline/shadow; that is a keyboard sample, not exhaustive keyboard or screen-reader certification.

- Pay statements390 subtitle contrast flags disappeared after settling. Both widths clean.
- Updates and New update at both widths were actual list/form content, not loading placeholders; all clean. The composer was read only, with no Publish or external send.
- Requests390’s earlier eight-second readiness timeout did not recur with actual waiting request content. Both widths clean.
- Team390 clean. Team1440 retained one axe contrast result for Search people. The screenshot visibly renders white text over teal glass. Computed input/placeholder color is white, opacity1, with no running animations. Axe instead assumes a pale canvas background, missing the painted teal band behind the transparent input. Raw screenshot sampling in the text region gave dominant teal backgrounds with white-text contrast6.10–6.45:1. This is a documented scanner background-model exception, **not** a reason to recolor the existing readable control. See `team-rendered-contrast.json` and `employees-1440.png`.

No persistent reduced-motion movement defect was observed in the settled cells. This does not prove every entrance frame conforms; the existing CSS intentionally permits short fades, and the initial broad sweep ran during some fades/loading. No animation was disabled merely to obtain a passing check.

## Invocation and artifacts

```
python3 /Users/josek0514/.codex/nevora-evidence/release-ready-20261129/live-owner-review/owner-audit/one-browser.py node /Users/josek0514/.codex/nevora-evidence/release-ready-20261129/accessibility-settled/probe.cjs 1440
# Repeat with390; probe covers Team and Pay statements.
# remaining.cjs with1440 and390 covers Updates, New update and Requests.
```

`settled-{1440,390}.json` and `remaining-{1440,390}.json` contain actual text, computed states, full violation nodes, keyboard targets and errors. Matching route-width PNGs were captured; Team desktop/phone and timecard/copy screenshots were visually inspected. The initial desktop driver had an ambiguous Pay statements heading selector and a Team heading timeout; `initial-1440.json` is retained. The selector was narrowed to h1, and the complete two-page desktop scenario rerun successfully.

`receipt.json` and `sweep-snapshot.json` preserve the broad sweep state at00:50:28UTC:54 rows,8 flagged rows,1 readiness error,45 zero-violation rows. **Thirteen rows visibly contained Loading or Checking today headings**, so raw zero-violation counts must not be reported as settled workflow acceptance. These include Home, Time exports, Build and publish, Week templates, Scheduling rules, Open shifts and Time corrections at the widths listed in the receipt. Parent-reported stable Home/Schedule/Things to do probes were not independently repeated in this receipt. The sweep continues; this is a timestamped classification, not its final total.

No source or CSS fix was made. Rams was not invoked because the parent confirmed included15/15 quota exhausted with no purchased quota and prohibited duplicate/paid reviews. No physical-device, hosted, assistive-technology or forced-color claim is made. The next audit gate is to replace each placeholder receipt with actual settled content and inspect any new persistent findings, preserving raw diagnostics.
