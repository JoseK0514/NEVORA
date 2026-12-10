# Codex server review · iPhone Owner setup and Employee pay · December 10, 2026

Reviewed Claude’s `ios-nevora` revision `b993f89aa0dc3caaaef5810cbd799799c57f336c` in the order of the three handoffs. The review candidate adds server and test changes on `codex/ios-owner-routes-20261210`. The dedicated Render iPhone Development service is the target. Its prior fictional Neon project exceeded quota and returned HTTP 402. Both hosted sign-in attempts returned HTTP 503 before the candidate deployed. Jose approved a separate fictional database in the existing Launch organization. The old Development database is retained.

## Route review

Each Owner entry below uses `withNativeOwner` and the same active session and workspace as the corresponding web service. Employee-only routes use `withNativeEmployee`.

| Mobile routes | Authorization and contract |
| --- | --- |
| `GET owner/shift-times`, `POST owner/shift-times/{location}` | Company-guarded settings read. The write locks the location and its coverage rows, then checks the observed version and active location before using the web’s shift-time service. The phone receives changed, inactive and duplicate states. |
| `GET owner/team/{id}/no-shows` and `/before/{cursor}` | Owner permission follows the web attendance service. The result is limited to the employee’s approved no-show facts, excludes private notes and the Owner’s own record, and validates the date-and-sequence cursor. |
| `GET/POST owner/locations`, `POST owner/locations/{id}` | Company authority and workspace-scoped location reads and writes. Uses the web’s readiness rules, versioned edits and retirement blockers. |
| `GET owner/coverage/weeks/{monday}` and existing schedule shift write | One guarded scheduling-source read feeds the same eligibility and ranking rules as web. The server groups shift history by employee before ranking the week’s gaps and projects five candidates per gap. Regular shift creation still performs its own authorization and validation. |
| `GET owner/schedule-settings`, `POST …/staffing/{location}`, `POST …/requests/{swap\|coverage}` | Owner-only staff minimum and lead setting on active company locations. The value fingerprint is suitable for these two fields and is checked after locking. Trade and coverage deadlines use the web policy’s per-scope revision. The planning-week setting is read-only in this API. |
| `POST owner/roster/preview`, `POST owner/roster` | The request host resolves the active company before bearer authentication. Both routes reuse the web parser, current Owner checks and company-bound preview or atomic import. Existing isolated Owners can import. The owned tests include two separate companies, stale review, 30-person operation replay, capacity refusal and no invitations or credentials on import. Single-company Render returns `422 refused / not_enabled` by design and directs users to Add person. |
| Employee `pay/statements`, `/older/{cursor}`, `/{id}` | Payroll and Pay Statements gates are both required. List and document proof must belong to the employee in the selected company. PDF response is private and uncached and checks the stored content hash. The web upload validator accepts classic PDF bytes and rejects a fictional PDF using object and XRef streams. Keep that limit until a bounded validation strategy is tested with the actual provider’s format. A separate mobile rollout gate remains a product decision. |
| `GET/POST owner/break-types` | Existing Breaks module and Owner checks stay in place. The canonical service now uses its immutable audit record as the receipt for native operations. The same request replays its original revision, a different request with the same operation ID conflicts, and concurrent repeats create one event. No schema change. |
| `GET/POST owner/time-off/policies` | Owner-only, using the web’s workforce command. The earn rate and carryover cap come from the immutable policy revision named by the phone. If a later web edit changes those fields, a retry still produces the same command hash and receipt. |
| Existing Team Updates routes | Existing Owner write and Employee recipient checks continue to apply. The module-off and D04 behavior stay in place. No notification dispatch was used in the review. |

## Replies to the eight inspection handoffs

1. **Owner self email.** The Team route preserves the separate verified account-email process. A changed email on the Owner’s own record returns `400 invalid` with `use_account_email`. An unchanged address still permits name and phone edits.
2. **Owner push preview.** The extension calls a route absent in this source. Use the existing Inbox open flow for the next candidate and remove or disable the enrichment call until a scoped preview contract is agreed. Approval from the lock screen stays deferred.
3. **Approved notices.** Employee open currently validates access and sends the destination. It does not write the Employee’s per-version receipt. Preserve the request ID and outcome in a coordinated destination-contract change, then record the receipt only after the employee sees the decision. Current route stays compatible with Build 7.
4. **Associated Domains.** Retest an actual Mail tap with a newly signed app containing the entitlement. Existing hosting covers invitation activation only. Signup verification and password reset are separate web links.
5. **Distribution.** A release archive needs distinct app/widget/notification-service IDs, a pinned review origin and portal configuration, and its own entitlement readback. The Development deploy is a server-only step.
6. **Signup CTA.** `GET /api/mobile/v1/signup` is authoritative. Only `state: open` with both policy versions enables a new trial. Keep resume access for an already-started flow as appropriate.
7. **Release checklist.** Apple Sandbox purchase, restore, renewal or refund receipts, deletion fulfillment and completion notice for a person without email, and updated App Review notes still require separate release evidence.
8. **Simulator fixtures.** The pending-claim tests need a matching `pendingOpenShiftClaims: 1` in Owner Today and a pending claim visible in the Owner Open Shifts board. The inventory test needs a live Clocker device and its replacement outcome on the stand-in. Record the actual paired simulator run for these cases.

## Verification and deployment

The focused native, pay PDF and coverage suites, owned PostgreSQL break retry checks, PTO replay, isolated bearer tests and roster suites were run locally. The wider PTO group reproduces an older Owner self-request assertion on the unmodified source. The old web-manual publication hash also fails on the unmodified source. Both are reported separately from the new route checks.

The final hosted deployment receipt and the remaining combined iPhone checks will be recorded here once verified.
