import {expect, it} from '@rstest/core';
import {invitationReply, nextPositions, parseInvitation, parseTeamCreate, parseTeamEdit, parseTeamStatus, positionsFailure, projectPerson, projectTeam, teamWriteReply} from './team';

const op = '3f1c2b9a-1d2e-4f5a-8b6c-7d8e9f0a1b2c';
const person = {id: '7', firstName: 'Rosa', lastName: 'Diaz', phone: '7875550101', email: 'rosa@cafe.example', role: 'EMPLOYEE', locationId: 'loc-1', positionIds: ['pos-1']};

it('builds the web create command for an Employee at one location, and refuses other shapes and roles', () => {
  expect(parseTeamCreate({operationId: op.toUpperCase(), employee: {...person, firstName: ' Rosa '}})).toEqual({
    operationId: op, employee: {id: '7', firstName: 'Rosa', lastName: 'Diaz', phone: '7875550101', email: 'rosa@cafe.example', role: 'EMPLOYEE',
      primaryLocationId: 'loc-1', eligibleLocationIds: ['loc-1'], positionIds: ['pos-1']},
  });
  expect(parseTeamCreate({operationId: op, employee: {...person, email: null, positionIds: []}})?.employee.email).toBeNull();
  for (const role of ['OWNER', 'MANAGER', 'LEAD']) expect(parseTeamCreate({operationId: op, employee: {...person, role}})).toBeNull();
  expect(parseTeamCreate({operationId: 'nope', employee: person})).toBeNull();
  expect(parseTeamCreate({operationId: op, employee: {...person, firstName: '  '}})).toBeNull();
  expect(parseTeamCreate({operationId: op, employee: {...person, extra: 1}})).toBeNull();
  expect(parseTeamCreate({operationId: op, employee: person, initialManagerScope: {}})).toBeNull();
});

it('names the create outcomes the app can act on', () => {
  expect(teamWriteReply({state: 'saved', receipt: {employeeId: '7'} as never})).toEqual({status: 200, body: {state: 'done', employeeId: '7'}});
  expect(teamWriteReply({state: 'invalid', fieldErrors: [{field: 'employee', message: 'x', code: 'ID_OR_EMAIL_IN_USE'}]}).body).toEqual({state: 'invalid', reason: 'id_or_email_in_use'});
  expect(teamWriteReply({state: 'invalid', fieldErrors: [{field: 'employee', message: 'x'}]}).body).toEqual({state: 'invalid', reason: 'details'});
  expect(teamWriteReply({state: 'outcome_unknown', operationId: op}).status).toBe(202);
  expect(teamWriteReply({state: 'conflict', reason: 'employee_changed'}).status).toBe(409);
  expect(teamWriteReply({state: 'unavailable'}).status).toBe(503);
});

it('projects the roster without contact details, and only active locations and positions to choose from', () => {
  const team = projectTeam(
    [{id: '7', firstName: 'Rosa', lastName: 'Diaz', phone: 'p', email: 'e', role: 'EMPLOYEE', primaryLocationId: 'loc-1', eligibleLocationIds: [], positionIds: [], active: true}],
    [{id: 'loc-1', name: 'Old San Juan', active: true}, {id: 'loc-2', name: 'Closed', active: false}] as never[],
    [{id: 'pos-1', name: 'Barista', active: true}, {id: 'pos-2', name: 'Old', active: false}] as never[], '8');
  expect(team.people).toEqual([{id: '7', firstName: 'Rosa', lastName: 'Diaz', role: 'EMPLOYEE', active: true, locationName: 'Old San Juan', hasEmail: true}]);
  expect(team.locations).toEqual([{id: 'loc-1', name: 'Old San Juan'}]);
  expect(team.positions).toEqual([{id: 'pos-1', name: 'Barista'}]);
  expect(team.suggestedId).toBe('8');
});

it('shows a person with where their invitation stands and the versions the next command needs', () => {
  const profile = {id: '7', firstName: 'Rosa', lastName: 'Diaz', phone: '7875550101', email: 'rosa@cafe.example', role: 'EMPLOYEE', primaryLocationId: 'loc-1', eligibleLocationIds: ['loc-1'], positionIds: ['pos-1'], active: true, updatedAt: 'v1'};
  const status = {state: 'ready', employeeId: '7', employeeVersion: 'v1', eligibility: 'INVITABLE', registeredEmailMasked: 'r***@cafe.example', invitationRevision: 0,
    invitation: null, delivery: 'UNAVAILABLE', deliveryAvailable: true, allowedCommands: ['ISSUE'], retryAfterMs: null} as const;
  const out = projectPerson(profile as never, [{id: 'loc-1', name: 'Old San Juan'}] as never[], [{id: 'pos-1', name: 'Barista'}] as never[], status as never);
  expect(out.person).toMatchObject({id: '7', locationName: 'Old San Juan', positions: ['Barista'], email: 'rosa@cafe.example'});
  expect(out.invitation).toMatchObject({state: 'ready', canSend: true, canCancel: false, employeeVersion: 'v1', revision: 0, current: null});
  expect(projectPerson(profile as never, [], [], {state: 'unavailable', reason: 'read_failed'}).invitation).toEqual({state: 'unavailable'});
});

it('accepts the web invitation command as is and reports whether the email left', () => {
  expect(parseInvitation({action: 'ISSUE', operationId: op, expectedEmployeeVersion: 'v1', expectedInvitationRevision: 0})).toEqual({action: 'ISSUE', operationId: op, expectedEmployeeVersion: 'v1', expectedInvitationRevision: 0});
  expect(parseInvitation({action: 'REVOKE', operationId: op, invitationId: op, expectedInvitationRevision: 1})?.action).toBe('REVOKE');
  expect(parseInvitation({action: 'ISSUE', operationId: op, expectedInvitationRevision: 0})).toBeNull();
  expect(parseInvitation({action: 'ISSUE', operationId: op, expectedEmployeeVersion: 'v1', expectedInvitationRevision: -1})).toBeNull();
  const receipt = {operationId: op, invitationId: op, revision: 1, employeeId: '7', action: 'ISSUE', committedAt: 't', expiresAt: 'x', delivery: 'PROVIDER_ACCEPTED'} as const;
  expect(invitationReply({state: 'saved', receipt}).body).toEqual({state: 'done', action: 'sent', expiresAt: 'x', delivery: 'sent'});
  expect(invitationReply({state: 'saved', receipt: {...receipt, delivery: 'FAILED'}}).body.delivery).toBe('failed');
  expect(invitationReply({state: 'limited', retryAfterMs: 1500})).toEqual({status: 429, body: {state: 'limited', retryAfterSeconds: 2}});
  expect(invitationReply({state: 'unavailable', reason: 'delivery_unavailable'}).body).toEqual({state: 'unavailable', reason: 'email_unavailable'});
});

it('adds the versions and choices the edit and status commands need, and the offboarding review once deactivated', () => {
  const profile = {id: '7', firstName: 'Rosa', lastName: 'Diaz', phone: '7875550101', email: undefined, role: 'EMPLOYEE', primaryLocationId: 'loc-2', eligibleLocationIds: ['loc-2'], positionIds: ['pos-1'], active: false, updatedAt: 'v9'};
  const locations = [{id: 'loc-1', name: 'Old San Juan', active: true}, {id: 'loc-2', name: 'Closed', active: false}] as never[];
  const out = projectPerson(profile as never, locations, [], {state: 'unavailable', reason: 'read_failed'},
    {self: false, followUp: [{kind: 'shift', id: 's1', date: '2026-12-08', location: 'OSJ', publishWeek: null}]});
  expect(out.person).toMatchObject({version: 'v9', locationId: null, positionIds: ['pos-1'], email: null, self: false, canChangeStatus: true,
    followUp: [{kind: 'shift', date: '2026-12-08', location: 'OSJ'}]});
  expect(projectPerson({...profile, role: 'MANAGER'} as never, locations, [], {state: 'unavailable', reason: 'read_failed'}).person.canChangeStatus).toBe(false);
  expect(projectPerson({...profile, active: true} as never, locations, [], {state: 'unavailable', reason: 'read_failed'}, {self: true, followUp: null}).person)
    .toMatchObject({canChangeStatus: false, followUp: []});
});

it('builds an edit from the app and refuses other shapes', () => {
  const edit = {operationId: op.toUpperCase(), expectedVersion: 'v9', person: {firstName: ' Rosa ', lastName: 'Diaz', phone: '7875550101', email: ' r@cafe.example ', locationId: 'loc-1', positionIds: ['b', 'a', 'a']}};
  expect(parseTeamEdit(edit)).toEqual({operationId: op, expectedVersion: 'v9',
    person: {firstName: 'Rosa', lastName: 'Diaz', phone: '7875550101', email: 'r@cafe.example', locationId: 'loc-1', positionIds: ['a', 'b']}});
  expect(parseTeamEdit({...edit, person: {...edit.person, email: null}})?.person.email).toBeNull();
  expect(parseTeamEdit({...edit, person: {...edit.person, role: 'OWNER'}})).toBeNull();
  expect(parseTeamEdit({...edit, person: {...edit.person, active: false}})).toBeNull();
  expect(parseTeamEdit({...edit, expectedVersion: ''})).toBeNull();
  expect(parseTeamEdit({...edit, operationId: 'x'})).toBeNull();
});

it('keeps retired positions the app doesn’t show, and saves positions only when they change', () => {
  const active = new Set(['bar', 'caja']);
  expect(nextPositions(['caja'], ['bar', 'old'], active)).toEqual(['caja', 'old']);
  expect(nextPositions(['bar'], ['bar', 'old'], active)).toBeNull();
  expect(nextPositions(['bar', 'gone'], ['bar'], active)).toBeNull();
  expect(nextPositions([], ['bar'], active)).toEqual([]);
});

it('builds a status change, with a location only when reactivating', () => {
  expect(parseTeamStatus({operationId: op, expectedVersion: 'v9', active: false})).toEqual({operationId: op, expectedVersion: 'v9', active: false, locationId: null});
  expect(parseTeamStatus({operationId: op, expectedVersion: 'v9', active: true, locationId: 'loc-1'})?.locationId).toBe('loc-1');
  expect(parseTeamStatus({operationId: op, expectedVersion: 'v9', active: false, locationId: 'loc-1'})?.locationId).toBeNull();
  expect(parseTeamStatus({operationId: op, expectedVersion: 'v9', active: 'no'})).toBeNull();
  expect(parseTeamStatus({operationId: op, expectedVersion: 'v9', active: true, role: 'OWNER'})).toBeNull();
});

it('names a failed positions save so the app can retry the same edit', () => {
  expect(positionsFailure(new Error('profile_stale')).body).toEqual({state: 'changed', reason: 'employee_changed'});
  expect(positionsFailure(new Error('x profile_position_invalid')).body).toEqual({state: 'invalid', reason: 'location_changed'});
  expect(positionsFailure(new Error('network')).body).toEqual({state: 'positions_failed'});
});
