# Verification and release tools

- `run-rstest.mjs` runs configured projects. The ordinary unit project and
  the separate SQL and browser projects have different setup and coverage.
  Use the inventory in `vitest-projects.json`.
- `ui-checks/` and the owned PostgreSQL runners use disposable local fixtures
  and verify their source and cleanup receipts. See `src/test/integration/AGENTS.md`.
- `release-build.mjs` binds its receipt to the selected source SHA. Changes
  to application bytes can require requalification of the published web guides
  through `manuals/build-manuals.mjs` and `manuals/check-manuals.mjs`.
- Preserve actual test outcomes and shard coverage. Keep authentication state,
  secret-bearing logs and browser traces out of tracked release artifacts.
