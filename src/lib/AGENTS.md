# Application rules and data

Business commands keep actor authority, current terms, and the operation receipt
in the same write model. Use the owning module to project views from those facts.

| Responsibility | Where to trace |
| --- | --- |
| Workspace and role authority | `workspace-routing/`, `company-access/`, `auth/` |
| Shift validation and requests | `scheduling/validate-shift.ts`, `data/shift-changes.ts`, `shift-changes/lifecycle.ts` |
| Approved leave and staffing | `time-off-staffing/`, `data/manager-dashboard.ts` |
| Clocker admission and commands | `clocker/`, then `data/notification-transactions.ts` for shared transaction support |
| Timecard revisions and exports | `timecards/`, `payroll-export/`, `payroll/` |
| Owner’s recorded no-shows | `timecards/recorded-no-shows.server.ts` reads the safe absence projection and follows undo or conversion; the private note stays in Timecards. |
| Notifications and delivery | `notifications/`, `data/notification-state.ts` |
| Company setup and onboarding | `company-bootstrap/`, `onboarding/`, `operations/` |

- Scope reads to the session and workspace. A location grant does not imply
  company access. Keep runtime database credentials out of fixtures and receipts.
- Preserve original command identity across retries. A stale review, uncertain
  commit, blocked rule and empty result need their respective existing states.
- Use business dates, time zones and published revisions as the domain modules
  define them. Local calendar labels alone are insufficient for time comparisons.
- For domain changes, verify the pure rule and the normal entry point with an
  owned database when the behavior depends on SQL, locks or revision history.
