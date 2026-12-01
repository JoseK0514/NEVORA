import { beforeEach, expect, it, rs } from '@rstest/core';
import { ScheduleShiftForm, type ScheduleShiftFormProps } from '@/components/schedule-shift-form';
import { findElementProps } from '@/test/react-props.test-support';
import type { Employee } from '@/lib/domain';
import {ScopedReadFrame,type ScopedObservation} from '@/components/company-access/scoped-read-frame';
import Edit from './edit/page';
import Add from './new/page';

const fixture = rs.hoisted(() => ({ selected: 'ACTIVE', denied: false }));
const employees: Employee[] = [
  { id: 'ACTIVE', firstName: 'Active', lastName: 'Person', role: 'MANAGER', active: true,
    positionIds: ['P1'], phone: '555-private-active', email: 'active@private.invalid', primaryLocationId: 'L1', eligibleLocationIds: ['L1','L2'] },
  { id: 'SELECTED', firstName: 'Retained', lastName: 'Person', role: 'EMPLOYEE', active: false,
    positionIds: ['P1'], phone: '555-private-selected', email: 'selected@private.invalid', primaryLocationId: 'L1', eligibleLocationIds: ['L1'] },
  { id: 'UNRELATED', firstName: 'Unrelated', lastName: 'Inactive', role: 'EMPLOYEE', active: false,
    positionIds: [], phone: '555-private-unrelated', email: 'unrelated@private.invalid', primaryLocationId: 'L1', eligibleLocationIds: ['L1'] },
];
rs.mock('@/lib/auth/permissions', () => ({ MANAGER_ROLES: ['OWNER','MANAGER'], canCreateAssignedShiftBatch: (role: string) => role === 'OWNER', requireRoles: async () => ({ id: 'M', role: 'MANAGER' }) }));
rs.mock('@/lib/auth/session', () => ({ requireSessionMutationProof: async () => ({ employee: { id: 'M', role: 'MANAGER' }, sessionTokenHash: 'a'.repeat(64) }) }));
rs.mock('@/lib/data/workspaces', () => ({ getWorkspace: async () => ({ id: 'W', timeZone: 'America/Puerto_Rico' }) }));
rs.mock('@/lib/company-access/operational-scope.server', () => ({
  readOperationalAuthority: async () => ({ state: 'ready', scope: { mode: 'COMPANY' } }),
  withOperationalCompany: async (_proof: unknown, load: () => Promise<unknown>) => fixture.denied
    ? { state: 'unavailable', reason: 'access_denied' }
    : { state: 'ready', data: await load(), authority: 'authority', observedAt: '2026-11-10T12:00:00Z', validForMs: 15000 },
}));
rs.mock('@/lib/data/employees', () => ({ listEmployees: async () => employees, listLocations: async () => [{ id: 'L1', shortName: 'Main', active: true }] }));
rs.mock('@/lib/data/positions', () => ({ listPositions: async () => [{ id: 'P1', name: 'Support', active: true }] }));
rs.mock('@/lib/data/schedules', () => ({ getShiftForManagement: async () => ({ id: 'SHIFT', employeeId: fixture.selected, employeeName: 'Retained person', locationId: 'L1', weekStart: '2026-11-09', date: '2026-11-10', startTime: '08:00', endTime: '16:00' }) }));
rs.mock('@/app/app/schedule/actions', () => ({ createShiftAction: rs.fn(), updateShiftAction: rs.fn(), deleteShiftAction: rs.fn() }));
rs.mock('@/lib/company-access/operational-read.server', () => ({ readOperationalShiftEditor: async () => { throw Error('Unexpected scoped reader'); }, readSchedulePendingChanges: async () => null }));
beforeEach(() => { fixture.selected = 'ACTIVE'; fixture.denied = false; });

const active = { id: 'ACTIVE', firstName: 'Active', lastName: 'Person', role: 'MANAGER', active: true, positionIds: ['P1'], locationIds: ['L1','L2'] };
it('add-shift serializes only active assignment choices, never contact or unrelated inactive rows', async () => {
  const page = await Add({ searchParams: Promise.resolve({ week: '2026-11-09', employeeId: 'UNRELATED' }) });
  const props = findElementProps<ScheduleShiftFormProps>(page, ScheduleShiftForm);
  expect(props.employees).toEqual([active]);
  expect(JSON.stringify(props.employees)).not.toMatch(/private|primaryLocationId|eligibleLocationIds|UNRELATED|SELECTED/);
});
it('edit-shift serializes the minimal active choices while preserving its real command identity', async () => {
  const props = findElementProps<ScheduleShiftFormProps>(await Edit({ searchParams: Promise.resolve({ shiftId: 'SHIFT' }) }), ScheduleShiftForm);
  expect(props.employees).toEqual([active]);
  expect(props.employeeId).toBe('ACTIVE');
  expect(props.hidden).toEqual({ shiftId: 'SHIFT' });
});
it('only the actually assigned inactive person may retain minimal edit context; unrelated inactive people stay server-side', async () => {
  fixture.selected = 'SELECTED';
  const props = findElementProps<ScheduleShiftFormProps>(await Edit({ searchParams: Promise.resolve({ shiftId: 'SHIFT' }) }), ScheduleShiftForm);
  expect(props.employees).toEqual([active, { id: 'SELECTED', firstName: 'Retained', lastName: 'Person', role: 'EMPLOYEE', active: false, positionIds: ['P1'] }]);
  expect(props.employeeId).toBe('SELECTED');
  expect(JSON.stringify(props.employees)).not.toMatch(/private|primaryLocationId|eligibleLocationIds|UNRELATED/);
});
it('current company-access denial withholds the client form and its employee catalog', async () => {
  fixture.denied = true;
  const page = await Edit({ searchParams: Promise.resolve({ shiftId: 'SHIFT' }) });
  expect(() => findElementProps(page, ScheduleShiftForm)).toThrow('boundary not found');
});
it.each(['add','edit'] as const)('%s excludes server-only catalogs from the enclosing client observation as well as the form',async mode=>{
  const page=mode==='add'?await Add({searchParams:Promise.resolve({week:'2026-11-09'})}):await Edit({searchParams:Promise.resolve({shiftId:'SHIFT'})});
  const props=findElementProps<{observation:ScopedObservation;children:unknown}>(page,ScopedReadFrame);
  expect(props.observation).toEqual({authority:'authority',observedAt:'2026-11-10T12:00:00Z',validForMs:15000});
  expect(JSON.stringify(props)).not.toMatch(/555-private|@private\.invalid|eligibleLocationIds|primaryLocationId|UNRELATED|SELECTED/);
});
