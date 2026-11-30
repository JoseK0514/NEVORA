# Scheduling

- The [approved weekly plan](../../../docs/product/specs/weekly-shift-planning/approved.md) distinguishes dated private plans, recurring coverage requirements, legacy take-shift postings, and requests.
- Dated plans are staffing intent. Existing assignment editors, publication and timekeeping continue to use `shifts`, which requires an employee.
- `weekly-shift-plan.ts` expands day selections and counts matched assignments for the preview. `../data/weekly-shift-plan.server.ts` applies the live operational scope and protects each write with the reviewed location revisions.
- `periods.ts` uses wall-time coordinates for schedule windows. Use `operational-rules.ts` for configured rest and overtime with each rule's correct time basis.
- `../data/open-shifts.server.ts` handles instant claims. Opening a shift for approval must not invoke this claim path.
