import { beforeEach, expect, it, rs } from '@rstest/core';

const m = rs.hoisted(() => ({ bearer: rs.fn(), destination: rs.fn(), leave: rs.fn(), shifts: rs.fn() }));
rs.mock('@/lib/auth/session', () => ({ readSessionForBearer: m.bearer }));
rs.mock('@/lib/data/portal-notification-list.server', () => ({ previewNotificationDestination: m.destination }));
rs.mock('@/lib/native-api/owner-request-queue.server', () => ({
  readOwnerTimeOffQueue: m.leave, readOwnerShiftChangeQueue: m.shifts,
}));
import { GET } from './route';

const owner = {
  sessionTokenHash: 'a'.repeat(64),
  employee: { id: 'qa-owner', firstName: 'Fictional', lastName: 'Owner', role: 'OWNER', primaryLocationId: 'loc-1' },
};
const get = (id = 'notification-1') => GET(
  new Request('https://company.example.invalid/api/mobile/v1/owner/notifications/' + encodeURIComponent(id) + '/preview', {
    headers: { authorization: 'Bearer ' + 'A'.repeat(43) },
  }),
  { params: Promise.resolve({ id }) },
);

beforeEach(() => {
  for (const fake of Object.values(m)) fake.mockReset();
  m.bearer.mockResolvedValue(owner);
});

it('returns the minimum preview for the exact pending leave item', async () => {
  m.destination.mockResolvedValue('/app/requests?tab=pending&requestId=leave-1');
  m.leave.mockResolvedValue({ state: 'ready', items: [
    { id: 'unrelated' },
    { id: 'leave-1', employeeName: 'Ana Rivera Díaz', startDate: '2030-10-12', endDate: '2030-10-13',
      reason: 'private', ptoMinutes: null, ptoPolicyLabel: null },
  ] });
  const response = await get();
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store, private');
  expect(await response.json()).toEqual({ apiVersion: 1, state: 'ready', preview: {
    kind: 'timeOff', requestId: 'leave-1', name: 'Ana R.', startDate: '2030-10-12', endDate: '2030-10-13',
    startAt: null, revision: null, approvable: true,
  } });
});

it('returns a revision and Review only for a shift change the Owner cannot approve from the banner', async () => {
  m.destination.mockResolvedValue('/app/exchange?tab=pending&requestId=swap-1');
  m.shifts.mockResolvedValue({ state: 'ready', items: [
    { id: 'swap-1', revision: 7, employeeName: 'Luis Ortiz', shift: { date: '2030-10-12' },
      otherShift: { date: '2030-10-13' }, canApprove: false, notice: 'review', note: 'private' },
  ] });
  expect(await (await get()).json()).toEqual({ apiVersion: 1, state: 'ready', preview: {
    kind: 'shiftChange', requestId: 'swap-1', name: 'Luis O.', startDate: '2030-10-12', endDate: '2030-10-13',
    startAt: null, revision: 7, approvable: false,
  } });
  expect(m.shifts).toHaveBeenCalledWith(owner, 'swap-1');
});

it('refuses non-Owners, unauthorized IDs, and requests that already left the pending queue', async () => {
  m.bearer.mockResolvedValueOnce({ ...owner, employee: { ...owner.employee, role: 'EMPLOYEE' } });
  expect((await get()).status).toBe(403);
  expect(m.destination).not.toHaveBeenCalled();
  m.destination.mockResolvedValueOnce(null);
  expect((await get()).status).toBe(404);
  expect(m.leave).not.toHaveBeenCalled();
  m.destination.mockResolvedValueOnce('/app/requests?tab=pending&requestId=decided');
  m.leave.mockResolvedValueOnce({ state: 'ready', items: [] });
  expect((await get()).status).toBe(404);
});
