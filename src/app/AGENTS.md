# Application entry points

- Signed-in pages, route-owned copy and server actions live under `app/`.
  Employee and management surfaces can share a URL and select different
  content after authorization. Test with the intended role.
- `api/` exposes HTTP route adapters. Reuse the owning domain parser and
  command or read service in `src/lib`. Keep browser identity, authorization,
  status codes and cache handling at the boundary.
- Intercepted pages under `app/@sheet` reuse the ordinary entry point. Check
  both the in-app sheet and a direct URL when changing a route with a sheet.
- Release profile, module availability and role or location authority are
  independent. Navigation visibility alone cannot enforce a server policy.
- Use the existing confirmation or pending operation receipt for writes.
  A successful redirect or URL query alone is insufficient proof of a commit.

## Entry points

| Workflow | Where to trace |
| --- | --- |
| Schedule, coverage and waiting requests | `app/schedule/`, `app/exchange/`, `app/requests/` |
| Manager and employee time | `app/timecards/`, `app/my-time/`, `app/payroll-export/` |
| Owner’s recorded no-shows by person | `app/employees/[employeeId]/attendance/` |
| Clocker | `clocker/`, `api/clocker/`, `app/settings/clocker/` |
| Employee native handoff | `api/mobile/`, `app/profile/`, `src/lib/native-shell/` |

First-release and full-profile differences belong in their existing gates.
Use page tests for branch selection and browser checks for both viewport layouts.
