import type { CreateEmployeeWithAccessCommand, EmployeeCoreAccessResult, InvitationResult, InvitationStatusResult } from '@/lib/company-access/model';
import type { InvitationCommand } from '@/lib/auth/invitations/model';
import type { Employee, Location, Position, UserRole } from '@/lib/domain';
import type { EmployeeManagementProfile } from '@/lib/data/employees';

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

/** One person: their details and where their invitation stands, with the versions an invitation command needs. */
export function projectPerson(profile: EmployeeManagementProfile, locations: Location[], positions: Position[], invitation: InvitationStatusResult) {
  const names = new Map(locations.map(l => [l.id, l.name]));
  const positionNames = new Map(positions.map(p => [p.id, p.name]));
  return {
    person: {
      id: profile.id, firstName: profile.firstName, lastName: profile.lastName, role: profile.role, active: profile.active,
      phone: profile.phone, email: profile.email ?? null, locationName: names.get(profile.primaryLocationId) ?? null,
      positions: profile.positionIds.map(id => positionNames.get(id)).filter((n): n is string => Boolean(n)),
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
