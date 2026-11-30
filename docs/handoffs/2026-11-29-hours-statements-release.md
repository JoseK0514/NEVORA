# Hours and external statements — release handoff

The release uses the existing finalized-hours export and provider-import statement workflows. `69d86017` was inspected; its launch guards were already present in the candidate. No merge of that commit was needed.

Runtime contract:
- `NEVORA_PAYROLL_EXPORTS_DISABLED=false` (or unset) permits hours exports; exact `true` closes export routes and UI. Authorization and finalized-time checks still apply.
- `NEVORA_PAYROLL_ENABLED=true` exposes authorized provider import/statement workflows and permits their worker. False/unset closes payroll APIs including historical statement reads, so do not turn this flag off to suppress native payroll.
- `NEVORA_PAYROLL_CALCULATION_MODE=external` keeps preparation on provider amounts. Production runtimes already force external mode, even with a provisional setting. Explicit development/test native mode remains available for isolated regression work.
- Provisioned workspaces still need their existing modules, grants, pay schedule and worker configuration. These flags do not grant authorization or start workers.

In external mode, the management destination is **Pay statements / Comprobantes de pago**, and approved hours remain **Time exports**. External management Home suppresses native payroll backlog/preparation and scheduled-payday tiles, keeping its timecard review path. Existing `/app/payroll` and document URLs remain intact. Provider amounts are imported, reviewed and approved through existing controls; NEVORA does not pay employees or claim that a provider payment occurred.

Historical native records remain readable. Native recalculation, correction, approval, publication and document-generation work cannot advance in external mode. Queued native PDF/PUBLISH jobs fail terminally with `NATIVE_CALCULATION_DISABLED`, preserving existing documents and avoiding automatic retry churn. The historical review offers existing document downloads without advertising calculation, correction, approval or automatic sharing.

Validation artifacts are in `.omo/evidence/hours-release/README.md`. Real hosted/physical-device acceptance is not claimed; browser and Rams review are coordinated by the parent release executor. No hosted database, production configuration, paid service or deployment was changed. Rollback is the scoped source commit; it does not modify existing records or erase documents.

## Original issued PDF increment

Additive migration `0085_issued_pay_statements.sql` stores original bytes, SHA-256, issuer/reference, employee, uploader, operation identity and creation time in a distinct append-only table. It must be installed before the upload/list code is served. Original documents are never passed through the NEVORA payroll calculator or PDF generator. The Owner selects an employee on `/app/payroll/issued`, confirms the original document, then shares it; the employee downloads from the separate Issued pay statements section on My pay. Only an Owner sees the company list; everyone’s My pay list is self-only. Current database role/session checks protect every read and download.

The server accepts plain PDFs up to 2 MB and 20 pages and rejects encryption, interactive actions, links, forms and embedded files. Downloads are attachments only, with private/no-store, nosniff and sandbox CSP headers. No inline endpoint exists. Same actor/operation and exact content replay the original receipt; changing the submission under that operation is a conflict. No email or provider API call is sent.

External management landing now exposes issued PDF sharing, hours exports, timecard review and earlier NEVORA-generated statement history, without native preparation/approval/payday/amount tiles. Original PDFs are labeled separately from statements NEVORA generated from imported amounts. The export receipt list compares saved source revisions/hashes/finalization with checked timecards, showing changed or unchecked sources while preserving the original downloadable bytes.

PDF acceptance is deliberately conservative: dictionary keys and PDFName action values are checked; compressed object and xref streams are rejected before pdf-lib parses them. At most 2 MB, 20 pages and 2,000 object terminators are admitted. Content/image streams are not rendered or decompressed by this path. This is bounded static-PDF admission, not an antivirus certification. Compact PDFs that use compressed object tables must be reissued in a supported static format by the provider. The uploaded bytes are never converted. Issued history now offers cursor-based older pages, 100 records per page, retaining the current workspace, Owner/self and session checks.

Final Employee Pay behavior: external mode opens original issued PDFs first and performs no scheduled-payday lookup. Earlier NEVORA-generated statements remain accessible through `/app/my-pay?history=generated`; existing statement/document notification parameters still open their historical view without a payday estimate. The Owner form keeps issued history readable when the team is empty and offers a Team link instead of an empty select. Native browser confirmation validation is retained, with immediate-sharing context and specific PDF/date/access refusal guidance.

## Statement sharing on the assembled branch

An Owner shares an already-issued PDF. The regular tools are sharing, time exports, timecard review and earlier statement records. Five former preparation or import bookmarks now land on Pay statements when no record is specified. A link with a stored record identifier retains that record. Historical amounts and documents are readable. New run commands from an authenticated statement-sharing account return PAY_STATEMENTS_ONLY, and its scheduled worker leaves queued legacy jobs untouched. The statement tools can render without reading the entire payroll history. A signed-in user can still read an earlier operation receipt through the existing recovery endpoint.

The staging database reached migration 0086. The separate recovery fixture retained the original PDF and gained one matching immutable upload receipt. No statement was added to the dedicated staging database. Application enrollment and hosted recipient readback remain open.
