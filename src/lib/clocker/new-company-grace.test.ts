import { describe, expect, it } from '@rstest/core';
import { isEarlyClockInGraceMinutes } from './schedule-candidates';
import { NEW_COMPANY_EARLY_CLOCK_IN_GRACE_MINUTES, newCompanyEarlyGraceStatement } from './new-company-grace';

describe('new company early clock-in allowance (Dec 2, 2026)', () => {
  it('starts a new company at 10 minutes, a value the Owner setting accepts', () => {
    expect(NEW_COMPANY_EARLY_CLOCK_IN_GRACE_MINUTES).toBe(10);
    expect(isEarlyClockInGraceMinutes(NEW_COMPANY_EARLY_CLOCK_IN_GRACE_MINUTES)).toBe(true);
  });
  it('writes version 1 for an active Owner of that company and never overwrites a saved setting', () => {
    const statement = newCompanyEarlyGraceStatement('workspace-fictional', 'OWNER-1');
    expect(statement.values).toEqual(['workspace-fictional', 'OWNER-1', 10]);
    expect(statement.text).toMatch(/INSERT INTO clocker_schedule_match_policy\(workspace_id,version,early_clock_in_grace_minutes,updated_by\)\s+SELECT \$1,1,\$3::integer,e\.id/);
    expect(statement.text).toContain("e.active AND e.role='OWNER' AND l.workspace_id=$1");
    expect(statement.text).toContain('ON CONFLICT (workspace_id) DO NOTHING');
    expect(statement.text).not.toMatch(/DO UPDATE|clocker_schedule_match_policy_revisions/);
  });
});
