/** A pending withdrawal and cancellation of an approval share the stored CANCELLED status. */
type LeaveDecision = {status: string; withdrawnByEmployee?: boolean; reviewedAt?: string | null; cancelledAt?: string | null};

export function employeeLeaveStatus(request: LeaveDecision) {
  return request.status === 'CANCELLED' && request.withdrawnByEmployee && !request.cancelledAt ? 'WITHDRAWN' : request.status;
}

export function employeeLeaveDecisionAt(request: LeaveDecision) {
  return employeeLeaveStatus(request) === 'CANCELLED' ? request.cancelledAt ?? null : request.reviewedAt ?? null;
}

export function newestLeaveDecisionFirst(a: LeaveDecision, b: LeaveDecision) {
  const latest = (request: LeaveDecision) => Date.parse(employeeLeaveDecisionAt(request) ?? '') || 0;
  return latest(b) - latest(a);
}
