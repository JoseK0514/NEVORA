import { beforeEach, expect, it, rs } from '@rstest/core';

// Who can cover, per role (finding 14, Dec 2, 2026): the read is the same for an open seat and for the rest of a shift
// someone hasn't clocked in for. Owners and company-wide Managers get the ranked list; a Manager limited to some
// locations and anyone else get "scoped" (the sheet then goes on to the Find cover page). Fictional data only.
const f = rs.hoisted(() => ({ proof: rs.fn(), company: rs.fn(), employees: rs.fn(), locations: rs.fn(), fairness: rs.fn(), context: rs.fn(), rank: rs.fn() }));
rs.mock('@/lib/auth/session', () => ({ requireSessionMutationProof: f.proof }));
rs.mock('@/lib/auth/permissions', () => ({ MANAGER_ROLES: ['OWNER', 'MANAGER'] }));
rs.mock('@/lib/company-access/operational-scope.server', () => ({ withOperationalCompany: f.company }));
rs.mock('@/lib/data/employees', () => ({ listEmployees: f.employees, listLocations: f.locations }));
rs.mock('@/lib/data/hour-fairness', () => ({ listHourFairness: f.fairness }));
rs.mock('@/lib/data/schedules', () => ({ getShiftValidationContext: f.context }));
rs.mock('@/lib/scheduling/coverage-ranking', () => ({ rankCoverageCandidates: f.rank }));
const { readCoverPeopleAction } = await import('./cover-actions');

const seat = { weekStart: '2026-11-30', date: '2026-12-02', locationId: 'loc-1', startTime: '21:10', endTime: '23:45' };
const as = (role: string) => ({ employee: { id: `qa-${role.toLowerCase()}`, role }, sessionTokenHash: 'fictional' });
const company = async (_proof: unknown, load: () => Promise<unknown>) => ({ state: 'ready', data: await load() });

beforeEach(() => {
  rs.clearAllMocks();
  f.company.mockImplementation(company);
  f.employees.mockResolvedValue([{ id: 'DM-02', firstName: 'Bruno', lastName: 'QA', role: 'EMPLOYEE', primaryLocationId: 'loc-1', active: true, phone: '+17875550102' }]);
  f.locations.mockResolvedValue([{ id: 'loc-1', shortName: 'Condado' }]);
  f.fairness.mockResolvedValue([]);
  f.context.mockResolvedValue({ employee: { maximumWeeklyHours: 40 } });
  f.rank.mockImplementation((inputs: { employeeName: string; primaryLocationId: string; rules: { candidate: { employeeId: string }; employee: { maximumWeeklyHours: number } } }[]) =>
    inputs.map(input => ({ ...input, employeeId: input.rules.candidate.employeeId, scheduledHours: 12, evaluation: { projectedHours: [{ projectedHours: 14.6 }] } })));
});

it.each(['OWNER', 'MANAGER'])('%s with company-wide authority gets the ranked people for the same position', async role => {
  f.proof.mockResolvedValue(as(role));
  const read = await readCoverPeopleAction({ ...seat, positionId: 'pos-barista' });
  expect(read).toEqual({ state: 'ready', people: [{ employeeId: 'DM-02', name: 'Bruno QA', weekHours: 12, afterHours: 14.6, limit: 40, phone: '+17875550102', home: 'Condado' }] });
  expect(f.context).toHaveBeenCalledWith({ employeeId: 'DM-02', locationId: 'loc-1', date: '2026-12-02', weekStart: '2026-11-30', positionId: 'pos-barista' });
  expect(f.rank.mock.calls[0][0][0].rules.candidate).toMatchObject({ startTime: '21:10', endTime: '23:45', positionId: 'pos-barista', isDesignatedLead: false });
});

it('an open seat with no position reads as before', async () => {
  f.proof.mockResolvedValue(as('OWNER'));
  await readCoverPeopleAction(seat);
  expect(f.context).toHaveBeenCalledWith({ employeeId: 'DM-02', locationId: 'loc-1', date: '2026-12-02', weekStart: '2026-11-30', positionId: undefined });
});

it('a Manager limited to some locations is told "scoped", without a company read', async () => {
  f.proof.mockResolvedValue(as('MANAGER'));
  f.company.mockResolvedValue({ state: 'unavailable', reason: 'access_denied' });
  expect(await readCoverPeopleAction(seat)).toEqual({ state: 'unavailable', reason: 'scoped' });
  expect(f.employees).not.toHaveBeenCalled();
});

it.each(['LEAD', 'EMPLOYEE'])('%s cannot read who can cover', async role => {
  f.proof.mockResolvedValue(as(role));
  expect(await readCoverPeopleAction(seat)).toEqual({ state: 'unavailable', reason: 'scoped' });
  expect(f.company).not.toHaveBeenCalled();
});

it('refuses a window or position it cannot use', async () => {
  f.proof.mockResolvedValue(as('OWNER'));
  expect(await readCoverPeopleAction({ ...seat, date: '2026-12-08' })).toEqual({ state: 'unavailable', reason: 'invalid' });
  expect(await readCoverPeopleAction({ ...seat, startTime: '9:10' })).toEqual({ state: 'unavailable', reason: 'invalid' });
  expect(await readCoverPeopleAction({ ...seat, positionId: 'x'.repeat(201) })).toEqual({ state: 'unavailable', reason: 'invalid' });
  expect(f.company).not.toHaveBeenCalled();
});
