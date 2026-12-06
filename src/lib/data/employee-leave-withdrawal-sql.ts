/** The pending withdrawal writer records the employee as reviewer. Management cancels an approval in separate columns. */
export const ownLeaveWithdrawalSql = `r.status='CANCELLED' AND r.reviewed_by=r.employee_id AND r.reviewed_at IS NOT NULL
  AND r.cancelled_by IS NULL AND r.cancelled_at IS NULL`;
