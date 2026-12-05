import type { CreateEmployeeWithAccessCommand, EmployeeCoreAccessResult, InvitationResult, InvitationStatusResult } from '@/lib/company-access/model';
import type { InvitationCommand } from '@/lib/auth/invitations/model';
import type { Employee, Location, Position, UserRole } from '@/lib/domain';
import type { EmployeeManagementProfile } from '@/lib/data/employees';
import type { OffboardingItem } from '@/lib/company-access/offboarding.server';

/**
 * The Owner's Team on the iPhone, over the web's own services. Adding a person sends the web's create command
 * (createEmployeeWithAccess) and inviting sends the web's invitation command (issueOrRevokeInvitation); those services
 * keep every permission, uniqueness, version and delivery rule. These functions only check the shape the app sends and
 * choose the fields the app shows.
 */

/** Roles an Owner adds from the phone: the roles the app serves (roles.ts), so everyone added can use it. */
export const NATIVE_TEAM_ROLES = ['EMPLOYEE'] as const satisfies readonly UserRole[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** The roster: active people first, then former ones, with the locations and positions an Owner picks from. */
export function projectTeam(employees: Employee[], locations: Location[], positions: Position[], suggestedId: string | null) {
  const names = new Map(locations.map(l => [l.id, l.name]));
  return {
    people: employees.map(e => ({
      id: e.id, firstName: e.firstName, lastName: e.lastName, role: e.role, active: e.active,
      locationName: names.get(e.primaryLocationId) ?? null, hasEmail: Boolean(e.email),
    })),
    locations: locations.filter(l => l.active).map(l => ({ id: l.id, name: l.name })),
    positions: positions.filter(p => p.active).map(p => ({ id: p.id, name: p.name })),
    suggestedId,
  };
}

/**
 * POST /owner/team body: {operationId, employee:{id, firstName, lastName, phone, email|null, role, locationId,
 * positionIds}}. Builds the web's create command; the service validates the values again.
 */
export function parseTeamCreate(value: unknown): CreateEmployeeWithAccessCommand | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(k => k !== 'operationId' && k !== 'employee') || typeof body.operationId !== 'string' || !UUID.test(body.operationId)) return null;
  const e = body.employee;
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const p = e as Record<string, unknown>;
  const keys = ['id', 'firstName', 'lastName', 'phone', 'email', 'role', 'locationId', 'positionIds'];
  if (Object.keys(p).some(k => !keys.includes(k))) return null;
  if (!isText(p.id, 128) || !isText(p.firstName, 160) || !isText(p.lastName, 160) || !isText(p.phone, 40) || !isText(p.locationId, 200)) return null;
  if (p.email !== null && !isText(p.email, 254)) return null;
  if (!(NATIVE_TEAM_ROLES as readonly unknown[]).includes(p.role)) return null;
  const positionIds = p.positionIds ?? [];
  if (!Array.isArray(positionIds) || positionIds.length > 100 || !positionIds.every(id => isText(id, 200))) return null;
  return {
    operationId: body.operationId.toLowerCase(),
    employee: {
      id: p.id.trim(), firstName: p.firstName.trim(), lastName: p.lastName.trim(), phone: p.phone.trim(),
      email: typeof p.email === 'string' ? p.email.trim() : null, role: 'EMPLOYEE', primaryLocationId: p.locationId.trim(),
      eligibleLocationIds: [p.locationId.trim()], positionIds: positionIds as string[],
    },
  };
}

/** Field problems the app can name. Anything else is a refusal the app shows as "check the details". */
function fieldCode(error: { field: string; code?: string }): string {
  if (error.code === 'ID_OR_EMAIL_IN_USE') return 'id_or_email_in_use';
  if (error.code === 'CATALOGUE_CHANGED') return 'location_changed';
  return 'details';
}

/** The create result in the app's vocabulary: done, invalid (with a reason), changed, unknown (retry the same operation). */
export function teamWriteReply(result: EmployeeCoreAccessResult): { status: number; body: Record<string, unknown> } {
  switch (result.state) {
    case 'saved': return { status: 200, body: { state: 'done', employeeId: result.receipt.employeeId } };
    case 'invalid': return { status: 400, body: { state: 'invalid', reason: result.fieldErrors.map(fieldCode)[0] ?? 'details' } };
    case 'conflict': return { status: 409, body: { state: 'changed', reason: result.reason } };
    case 'outcome_unknown': return { status: 202, body: { state: 'unknown' } };
    default: return { status: 503, body: { state: 'unavailable' } };
  }
}

/** What the person page offers besides the details: the edit and status commands, and, once someone is deactivated,
 * the web's offboarding read (future shifts, open time, corrections) for the Owner to review. */
export type PersonContext = { self: boolean; followUp: OffboardingItem[] | null };

/** One person: their details and where their invitation stands, with the versions the edit, status and invitation
 * commands need. */
export function projectPerson(profile: EmployeeManagementProfile, locations: Location[], positions: Position[], invitation: InvitationStatusResult,
  context: PersonContext = { self: false, followUp: null }) {
  const names = new Map(locations.map(l => [l.id, l.name]));
  const positionNames = new Map(positions.map(p => [p.id, p.name]));
  const primaryActive = locations.some(l => l.id === profile.primaryLocationId && l.active);
  return {
    person: {
      id: profile.id, firstName: profile.firstName, lastName: profile.lastName, role: profile.role, active: profile.active,
      phone: profile.phone, email: profile.email ?? null, locationName: names.get(profile.primaryLocationId) ?? null,
      positions: profile.positionIds.map(id => positionNames.get(id)).filter((n): n is string => Boolean(n)),
      version: profile.updatedAt,
      locationId: primaryActive ? profile.primaryLocationId : null,
      positionIds: profile.positionIds,
      self: context.self,
      canChangeStatus: !context.self && (profile.active || profile.role !== 'MANAGER'),
      followUp: context.followUp?.map(item => ({ kind: item.kind, date: item.date, location: item.location })) ?? [],
    },
    invitation: invitation.state === 'ready' ? {
      state: 'ready',
      eligibility: invitation.eligibility,
      emailMasked: invitation.registeredEmailMasked,
      current: invitation.invitation ? { id: invitation.invitation.id, state: invitation.invitation.state, issuedAt: invitation.invitation.issuedAt, expiresAt: invitation.invitation.expiresAt } : null,
      delivery: invitation.delivery,
      canSend: invitation.allowedCommands.includes('ISSUE'),
      canCancel: invitation.allowedCommands.includes('REVOKE'),
      deliveryAvailable: invitation.deliveryAvailable,
      employeeVersion: invitation.employeeVersion,
      revision: invitation.invitationRevision,
    } : { state: 'unavailable' },
  };
}

/** POST /owner/team/{id}/invitation body: the web's invitation command, as is. */
export function parseInvitation(value: unknown): InvitationCommand | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId) || typeof v.expectedInvitationRevision !== 'number'
    || !Number.isInteger(v.expectedInvitationRevision) || v.expectedInvitationRevision < 0) return null;
  if (v.action === 'ISSUE' && Object.keys(v).length === 4 && isText(v.expectedEmployeeVersion, 100)) {
    return { action: 'ISSUE', operationId: v.operationId.toLowerCase(), expectedEmployeeVersion: v.expectedEmployeeVersion, expectedInvitationRevision: v.expectedInvitationRevision };
  }
  if (v.action === 'REVOKE' && Object.keys(v).length === 4 && typeof v.invitationId === 'string' && UUID.test(v.invitationId)) {
    return { action: 'REVOKE', operationId: v.operationId.toLowerCase(), invitationId: v.invitationId.toLowerCase(), expectedInvitationRevision: v.expectedInvitationRevision };
  }
  return null;
}

/** The invitation result in the app's vocabulary. `delivery` says whether the email left: sent, unknown or failed. */
export function invitationReply(result: InvitationResult): { status: number; body: Record<string, unknown> } {
  switch (result.state) {
    case 'saved': {
      const d = result.receipt.delivery;
      return { status: 200, body: { state: 'done', action: result.receipt.action === 'ISSUE' ? 'sent' : 'canceled', expiresAt: result.receipt.expiresAt,
        delivery: d === 'PROVIDER_ACCEPTED' ? 'sent' : d === 'FAILED' ? 'failed' : 'unknown' } };
    }
    case 'limited': return { status: 429, body: { state: 'limited', retryAfterSeconds: Math.ceil(result.retryAfterMs / 1000) } };
    case 'conflict': return { status: 409, body: { state: 'changed', reason: result.reason } };
    case 'invalid': return { status: 400, body: { state: 'invalid' } };
    case 'outcome_unknown': return { status: 202, body: { state: 'unknown' } };
    default: return { status: 503, body: { state: 'unavailable', reason: result.reason === 'delivery_unavailable' ? 'email_unavailable' : 'unavailable' } };
  }
}

/**
 * POST /owner/team/{id} body: {operationId, expectedVersion, person:{firstName, lastName, phone, email|null, locationId,
 * positionIds}}. The details go through the web's core profile command (role and status as they are); the positions
 * through the web's scheduling profile command. The services check every value again.
 */
export type TeamEdit = {
  operationId: string; expectedVersion: string;
  person: { firstName: string; lastName: string; phone: string; email: string | null; locationId: string; positionIds: string[] };
};
export function parseTeamEdit(value: unknown): TeamEdit | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(k => !['operationId', 'expectedVersion', 'person'].includes(k))) return null;
  if (typeof body.operationId !== 'string' || !UUID.test(body.operationId) || !isText(body.expectedVersion, 100)) return null;
  const p = body.person;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const f = p as Record<string, unknown>;
  if (Object.keys(f).some(k => !['firstName', 'lastName', 'phone', 'email', 'locationId', 'positionIds'].includes(k))) return null;
  if (!isText(f.firstName, 160) || !isText(f.lastName, 160) || !isText(f.phone, 2048) || !isText(f.locationId, 200)) return null;
  if (f.email !== null && !isText(f.email, 254)) return null;
  if (!Array.isArray(f.positionIds) || f.positionIds.length > 100 || !f.positionIds.every(id => isText(id, 200))) return null;
  return {
    operationId: body.operationId.toLowerCase(), expectedVersion: body.expectedVersion,
    person: { firstName: f.firstName.trim(), lastName: f.lastName.trim(), phone: f.phone, email: typeof f.email === 'string' ? f.email.trim() : null,
      locationId: f.locationId.trim(), positionIds: [...new Set(f.positionIds as string[])].sort() },
  };
}

/** The positions to save: the ones picked in the app (active positions only) plus any retired ones the person still
 * holds, which the app doesn't show and the web keeps. Null when nothing changes. */
export function nextPositions(picked: readonly string[], current: readonly string[], activeIds: ReadonlySet<string>): string[] | null {
  const next = [...new Set([...picked.filter(id => activeIds.has(id)), ...current.filter(id => !activeIds.has(id))])].sort();
  const now = [...new Set(current)].sort();
  return next.length === now.length && next.every((id, i) => id === now[i]) ? null : next;
}

/** POST /owner/team/{id}/status body: {operationId, expectedVersion, active, locationId?}. locationId only when
 * reactivating someone whose location was closed. */
export type TeamStatus = { operationId: string; expectedVersion: string; active: boolean; locationId: string | null };
export function parseTeamStatus(value: unknown): TeamStatus | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(k => !['operationId', 'expectedVersion', 'active', 'locationId'].includes(k))) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId) || !isText(v.expectedVersion, 100) || typeof v.active !== 'boolean') return null;
  if (v.locationId !== undefined && v.locationId !== null && !isText(v.locationId, 200)) return null;
  return { operationId: v.operationId.toLowerCase(), expectedVersion: v.expectedVersion, active: v.active,
    locationId: typeof v.locationId === 'string' && v.active ? v.locationId.trim() : null };
}

/** The scheduling profile save's errors (thrown by the web data layer) in the app's vocabulary. */
export function positionsFailure(error: unknown): { status: number; body: Record<string, unknown> } {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('profile_stale')) return { status: 409, body: { state: 'changed', reason: 'employee_changed' } };
  if (message.includes('profile_position_invalid') || message.includes('profile_location_invalid')) return { status: 400, body: { state: 'invalid', reason: 'location_changed' } };
  return { status: 503, body: { state: 'positions_failed' } };
}
