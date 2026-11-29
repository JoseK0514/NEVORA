# Guide build on b18b3d157 (Schedule: Shift times, Fill the week, simpler Publish)

`guides-b18b3d157.bundle` holds one commit on ref `guides-b18b`: `6af8fe6e1a37b8e5d7df2eb164464cded31e4003`, parent `b18b3d157`, the six PDFs and
`manifest.json` only (`--date 2026-11-29`). No guide text changed.

    git fetch docs/handoffs/2026-11-23-phase2-cloud/guides/guides-b18b3d157.bundle guides-b18b

Application hash `e9731e6551cf085eabb49737c0ce6906c3e0bfa1669000d5ab98c56cb3d92f7f`; `check-manuals` verifies all six;
manual-publication and manual-bundle 57/57; pages: owner 10, manager-lead 5, employee 4, rondo 5, developer 7,
operations 7 (Manager/Lead and Employee grew with the guide text already on the branch).

## Flags requested
- No guide quotes "Start from", "Copy last week" on Publish, or weekly-hour-target warnings on Publish.
- Owner step 2 and Manager/Lead name **Copy previous week** and **Week templates**: both are still in the Schedule
  options menu, so the text is accurate; it doesn't mention **Fill the week** (Use shift times, Copy last week, Use a
  saved week) or **Shift times**.
- Owner step 3 (Publish lists draft locations, pending changes and blockers) still holds: coverage, Lead and setup
  warnings stay; only weekly-hour-target warnings left Publish, and the guide never mentioned those.
- All 307 quoted labels exist at b18b3d157.

Text matches the PDFs committed at b18b3d157 apart from markers and line wrapping (that build used other fonts).
