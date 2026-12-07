/**
 * Find cover after an Owner approves a can't-work (Phase 2 Owner, Dec 7, 2026). Pure projections for
 * owner-cover.server.ts, which reads the web's own cover request: approving a can't-work opens a linked COVERAGE
 * request (src/lib/data/shift-changes.ts, APPROVE_CALLOUT) and the marketplace decides who may claim it
 * (src/lib/scheduling/shift-change-evaluation.ts). Nothing here decides eligibility; it only names, from facts the
 * rules already computed, why each eligible person is listed.
 */

/** Where the cover stands. `waiting`: someone claimed it and the Owner's OK is needed (it's in Requests). */
export type CoverStatus = 'open' | 'waiting' | 'covered' | 'closed' | 'not_open';

/** Why someone is listed, beyond being free and qualified (the rules already decided that). */
export type CoverReason = 'under_target' | 'home_location' | 'availability_confirmed';

export type CoverCandidateFacts = {
  employeeId: string;
  name: string;
  decision: 'ELIGIBLE' | 'MANAGER_REVIEW';
  /** The shift's week, from the rules' own projection. */
  week: { existingHours: number; projectedHours: number; maximumHours: number; targetHours?: number } | null;
  primaryLocationId: string | null;
  availabilityConfirmed: boolean;
  invitedAt: string | null;
};

export type CoverPerson = {
  employeeId: string;
  name: string;
  /** Taking it goes to the Owner for approval (the company's rules route it to review, for example projected overtime). */
  needsYourOk: boolean;
  weekHours: number;
  afterHours: number;
  limit: number | null;
  targetHours: number | null;
  reasons: CoverReason[];
  /** When this person last got "Coverage available" for this shift, from approval or an offer. */
  invitedAt: string | null;
};

const hours = (value: number) => Math.round(value * 100) / 100;

/** Keeps the rules' order (fairness first) and names each person's reasons. */
export function projectCoverPeople(candidates: readonly CoverCandidateFacts[], shiftLocationId: string): CoverPerson[] {
  return candidates.map(c => {
    const reasons: CoverReason[] = [];
    const target = c.week?.targetHours;
    if (target !== undefined && c.week && c.week.existingHours < target) reasons.push('under_target');
    if (c.primaryLocationId && c.primaryLocationId === shiftLocationId) reasons.push('home_location');
    if (c.availabilityConfirmed) reasons.push('availability_confirmed');
    return {
      employeeId: c.employeeId, name: c.name, needsYourOk: c.decision === 'MANAGER_REVIEW',
      weekHours: hours(c.week?.existingHours ?? 0), afterHours: hours(c.week?.projectedHours ?? 0),
      limit: c.week ? hours(c.week.maximumHours) : null, targetHours: target === undefined ? null : hours(target),
      reasons, invitedAt: c.invitedAt,
    };
  });
}

/** The cover request's effective status (after deadlines) as the app shows it. */
export function coverStatus(effectiveStatus: string | null): CoverStatus {
  switch (effectiveStatus) {
    case 'OPEN': return 'open';
    case 'EMPLOYEE_PENDING': case 'MANAGER_PENDING': return 'waiting';
    case 'APPROVED': return 'covered';
    case null: return 'not_open';
    default: return 'closed';
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID = /^[A-Za-z0-9_.:-]{1,200}$/;
export const isCoverId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

/** An offer: one operation, 1 to 20 different people. */
export function parseCoverOffer(body: unknown): { operationId: string; employeeIds: string[] } | null {
  if (!body || typeof body !== 'object') return null;
  const { operationId, employeeIds } = body as Record<string, unknown>;
  if (typeof operationId !== 'string' || !UUID.test(operationId)) return null;
  if (!Array.isArray(employeeIds) || employeeIds.length < 1 || employeeIds.length > 20 || !employeeIds.every(isCoverId)) return null;
  if (new Set(employeeIds).size !== employeeIds.length) return null;
  return { operationId: operationId.toLowerCase(), employeeIds: employeeIds as string[] };
}

/** One notification per person per offer: a retried offer finds the same rows and sends nothing twice. */
export function coverOfferEventKey(environment: string, requestId: string, employeeId: string, operationId: string): string {
  return [environment, 'COVERAGE_OFFER', requestId, employeeId, operationId].map(encodeURIComponent).join(':');
}

/**
 * How long after "Coverage available" reached someone for this shift before an Owner can send it to them again.
 * It only limits notification noise: who may claim the shift doesn't change. An adjustable default, pending Jose.
 */
export const COVER_REOFFER_COOLDOWN_MINUTES = 15;

export type CoverSkipReason = 'recently_offered' | 'not_eligible';
export type CoverSkipped = { employeeId: string; reason: CoverSkipReason };

/** The people asked for but not sent this offer, each with why: asked too recently, or can't take the shift. */
export function coverSkipped(asked: readonly string[], offered: readonly string[], recent: ReadonlySet<string>): CoverSkipped[] {
  return asked.filter(id => !offered.includes(id))
    .map(employeeId => ({ employeeId, reason: recent.has(employeeId) ? 'recently_offered' : 'not_eligible' }));
}
