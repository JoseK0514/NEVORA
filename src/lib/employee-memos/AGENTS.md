# Employee memos

`model.ts` holds the shared record and copy shapes. `service.server.ts` uses the request-bound workspace executor and returns only role-scoped records. `actions.ts` accepts a signed intent bound to the session, action, record and revision. The command and immutable history live in `db/migrations/0091_employee_memos.sql`.

Owner pages start at `/app/employees/memos`. Employee and Lead pages start at `/app/profile/memos`. The employee Home read includes only a generic task flag. Resolve downloads through the same authorized detail read and use private, no-store responses.

The Owner edits drafts and templates. Sending freezes the recipient and content. Keep receipt, refusal and response as distinct events. Keep original and replacement copies linked. A wrong-recipient withdrawal removes all recipient access. Attendance is independently verified at send and receipt. Keep memo commands out of scheduling, leave, pay and punches.

`NEVORA_EMPLOYEE_MEMOS_ENABLED=1` enables this workflow. Keep release approval and fixture enablement separate.

Use the owned PostgreSQL runner with `vitest.employee-memos.config.mts` for data and permission tests and `vitest.employee-memos-browser.config.mts` for desktop and mobile. Put browser evidence outside the checkout and use fictional accounts.
