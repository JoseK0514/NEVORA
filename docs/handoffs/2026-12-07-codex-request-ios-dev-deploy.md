# Request to Codex: iPhone Development deploy (December 7, 2026)

Status: open. Jose approved every item below on December 7, 2026. Codex: update this file's Status line and SCRUM-99 when done.
From now on, Claude commits requests for Codex as files like this in docs/handoffs/ on ios-nevora, and Jose only points Codex at the file.

Codex, three items from Jose (Dec 7, 2026) for the iPhone release. Claude owns the app; you own hosting and deploys.

1. Deploy cea46295e to a dedicated iPhone Development URL (approved by Jose)
- Source: GitHub JoseK0514/NEVORA, branch ios-nevora. Deploy exactly cea46295e: minimum iOS 18 plus the Remember me and time-row polish. The "iPhone (ios-nevora)" workflow is green on it (run 47888504423). Deploy only that SHA, even if ios-nevora moves on.
- Use a dedicated iPhone Development HTTPS URL with an isolated fictional database.
- Database: for a new database, run the full canonical bootstrap through 0104. For an existing approved fixture, verify its migration state and backup, then apply the missing migrations in order through 0104. Leave 0105 (QR invites) for Phase 4.
- The app reaches NEVORA sign-in directly: the iPhone build sets NEVORA_BACKEND_ORIGIN to this URL and leaves NEVORA_PORTAL_DOMAIN empty (one server, no workplace field). Release builds accept HTTPS only. The native API (/api/mobile/v1/...) has to answer from the phone without a browser login wall in front of it, so check that before you hand over the URL. Keep the app's own sign-in and every other protection in place.
- Fictional Owner and Employee accounts must sign in on a physical iPhone. Claude builds and installs the app on Jose's iPhone once Jose has signed into Xcode. Jose enters the fictional passwords; nobody prints them.
- Handoff: docs/handoffs/2026-12-07-ios-phases-1-and-2.md on ios-nevora (routes, database, results, flakes, what wasn't run).
- Release sequence: you deploy cea46295e to this Development URL once, then Claude and Jose run the app on a physical iPhone against it, then Jose approves main. This doesn't authorize a main merge, a production deploy, production data or credentials, or new paid services.
- Record in SCRUM-99: the URL, the deployment ID, the exact SHA, the database and migration readback, and the test results. Send Claude the URL and the deployment ID too.

2. Fix the 2 critical Dependabot alerts this week (approved by Jose)
- Alerts #8 (GHSA-2464-fhr4-w9xw) and #10 (GHSA-673q-mjm6-r5xr), both in `next` (package.json). Version 16.4.1 fixes both.
- Make the change on your own branch, run the web checks and send Claude the commit so it can rerun the iPhone server suites on top of it.

3. Hosting stays with you (Jose's decision)
- Claude doesn't change Vercel, Neon or the deploy settings.

For your attention (no action needed from the iPhone side):
- src/test/manual-publication.test.ts fails because the checked-in web manuals no longer match the content hash. It also fails at 4f8b8a222, before the iPhone work. The ios-nevora workflow shows it as a known warning. The web manuals are yours.
- The handoff also lists two follow-ups for you: the calendar token in the URL path, and the observed_at format in the CSV.
