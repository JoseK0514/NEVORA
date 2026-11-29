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
