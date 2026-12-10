import { expect, it } from '@rstest/core';
import { staffingVersion } from '@/lib/data/schedule-health';
import { parseRequestPolicySave, parseStaffingSave, policyAlreadySaved, projectScheduleSettings } from './owner-schedule-settings';

const op = '6f1c2a4e-8b3d-4c5e-9f00-112233445566';

it('accepts a staffing save with the version format the read sends', () => {
  expect(staffingVersion({ minimumStaffPerShift: 4, requiresDesignatedLead: true })).toBe('4|true');
  expect(staffingVersion({ minimumStaffPerShift: null, requiresDesignatedLead: null })).toBe('|');
  expect(parseStaffingSave({ operationId: op, expectedVersion: '|', people: 3, lead: false })).toEqual({ operationId: op, expectedVersion: '|', people: 3, lead: false });
  for (const bad of [
    { operationId: op, expectedVersion: '|', people: 0, lead: false },
    { operationId: op, expectedVersion: '|', people: 101, lead: false },
    { operationId: op, expectedVersion: '|', people: 2.5, lead: false },
    { operationId: op, expectedVersion: '|', people: 2, lead: 'no' },
    { operationId: op, expectedVersion: 'x', people: 2, lead: true },
    { operationId: op, people: 2, lead: true },
  ]) expect(parseStaffingSave(bad)).toBeNull();
});

it('accepts a request policy only when finishing comes no earlier than asking', () => {
  const save = { operationId: op, expectedRevision: 2, mode: 'MANAGER_REVIEW', askMinutes: 1440, finishMinutes: 120 };
  expect(parseRequestPolicySave(save)).toEqual(save);
  expect(parseRequestPolicySave({ ...save, mode: null, askMinutes: null, finishMinutes: null })).not.toBeNull();
  expect(parseRequestPolicySave({ ...save, finishMinutes: 2000 })).toBeNull();
  expect(parseRequestPolicySave({ ...save, mode: 'ALWAYS' })).toBeNull();
  expect(parseRequestPolicySave({ ...save, askMinutes: -1 })).toBeNull();
  expect(parseRequestPolicySave({ ...save, expectedRevision: '2' })).toBeNull();
});

it('hears done after a lost reply only when the scope reads as the save asked', () => {
  const save = parseRequestPolicySave({ operationId: op, expectedRevision: 0, mode: 'AUTOMATIC_WHEN_VALID', askMinutes: 60, finishMinutes: 0 })!;
  expect(policyAlreadySaved({ revision: 1, mode: 'AUTOMATIC_WHEN_VALID', submissionAdvanceMinutes: 60, completionAdvanceMinutes: 0 }, save)).toBe(true);
  expect(policyAlreadySaved({ revision: 1, mode: 'AUTOMATIC_WHEN_VALID', submissionAdvanceMinutes: 60, completionAdvanceMinutes: null }, save)).toBe(false);
});

it('sends each open location with its staffing, an unset policy as empty scopes, and no policy when it can’t be read', () => {
  const base = { locations: [{ id: 'a', name: 'Arecibo' }, { id: 'b', name: 'Bayamón' }],
    staffing: [{ locationId: 'a', locationName: 'A', minimumStaffPerShift: 3, requiresDesignatedLead: true }],
    versions: new Map([['a', '3|true']]), weekStartsOn: 1 };
  const read = projectScheduleSettings({ ...base, policy: null });
  expect(read.staffing).toEqual([
    { locationId: 'a', name: 'Arecibo', people: 3, lead: true, version: '3|true' },
    { locationId: 'b', name: 'Bayamón', people: null, lead: null, version: '|' },
  ]);
  expect(read.requests).toEqual({ swap: { revision: 0, mode: null, askMinutes: null, finishMinutes: null }, coverage: { revision: 0, mode: null, askMinutes: null, finishMinutes: null } });
  expect(read.weekStartsOn).toBe(1);
  expect(projectScheduleSettings({ ...base, policy: 'unavailable' }).requests).toBeNull();
});
