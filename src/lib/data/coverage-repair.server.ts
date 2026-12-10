import {assertOperationalAccess,assertOriginalOperationalAccess,isOperationalAuthorizationError,operationalScopeStatements,OperationalAuthorizationError,OperationalUnavailableError} from '../company-access/operational-scope.server';
import type {OperationalRead} from '../company-access/model';
import {buildManagerActionItems} from '../assistance/manager-actions';
import {workspaceReadGuard} from './workspaces';
import { createHash } from 'node:crypto';
import type { SessionMutationProof } from '../shift-changes/types';
import type { SqlExecutor } from '../notifications/types';
import { addDays, isValidWeekStart } from '../date-utils';
import { businessDate, shiftBoundaryInstants } from '../business-time';
import { minutesInWorkweek, shiftPeriod, type ShiftPeriodInput } from '../scheduling/periods';
import { calculateOpenShifts } from '../scheduling/open-shift-rule';
import { rankCoverageCandidates, type RankedCoverageCandidate } from '../scheduling/coverage-ranking';
import type { ValidationIssueCode } from '../scheduling/validate-shift';
import { CoverageRepairConflictError, parseCoverageRepairLocator, reportedCoverageState, type CoverageRepairLocator } from '../scheduling/coverage-repair';
import { generationSourceSql, type GenerationSource, type GenerationSourceRow } from './generation-guards';
import { mapSchedulingSourceFacts, type SchedulingSourceFacts } from './scheduling-source-facts';
import { assertManagementProof } from './management-session';
import { neonNotificationExecutor } from './notification-transactions';

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
function sourceVersion(source: GenerationSource) { return createHash('sha256').update(stable(source)).digest('hex'); }

type CoveragePeriod = Pick<CoverageRepairLocator, 'weekStart'|'locationId'|'date'|'startTime'|'endTime'|'positionId'>;

function coverageFacts(source: GenerationSource, weekStart: string, workspaceId = String(source.workspaces.find(w => w.singleton === true)?.id ?? source.workspaces[0]?.id)) {
  return mapSchedulingSourceFacts(source, {workspaceId,startDate:weekStart,endDate:addDays(weekStart,7),retainAdjacentCommitments:true});
}

/** One meaning of open shift (Jose, Dec 2, 2026): Find cover and the scoped open-shift rows work on places on a shift
 * time nobody fills (open-shift-rule.ts), the blocks Home and the Schedule count. */
function coverageHealth(facts: SchedulingSourceFacts, weekStart: string, visibleLocationIds?: readonly string[]) {
  return { coverageBlocks: calculateOpenShifts({ workspace: facts.workspace, positions: facts.positions, shifts: facts.ledger,
    locations: facts.locations.filter(l => l.active && (!visibleLocationIds || visibleLocationIds.includes(l.id))).map(l => ({ id: l.id, name: l.shortName, minimumStaffPerShift: facts.staffing.find(s => s.locationId === l.id)?.minimumStaffPerShift ?? null, requiresDesignatedLead: facts.staffing.find(s => s.locationId === l.id)?.requiresDesignatedLead ?? null })),
    employees: facts.employees.map(e => ({ ...e, name: `${e.firstName} ${e.lastName}` })), coverageWindows: facts.coverageWindows,
    weekDates: Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)) }) };
}

function coverageLocation(facts: SchedulingSourceFacts, period: CoveragePeriod) {
  const location = facts.locations.find(l => l.id === period.locationId && l.active);
  if (!facts.workspace.active || !location) throw new CoverageRepairConflictError();
  try { shiftBoundaryInstants(period, facts.workspace.timeZone); } catch { throw new CoverageRepairConflictError(); }
  return location;
}

/** Derive health and candidates from the same complete scheduling source as the write guard. */
export function deriveCoverageRepair(source: GenerationSource, supplied: CoverageRepairLocator, refresh = false) {
  const locator = parseCoverageRepairLocator(JSON.stringify(supplied));
  const facts = coverageFacts(source, locator.weekStart);
  const location = coverageLocation(facts, locator);
  const health = coverageHealth(facts, locator.weekStart);
  const block = health.coverageBlocks.find(b => b.key === locator.gapKey && b.locationId === locator.locationId && b.date === locator.date && b.startTime === locator.startTime && b.endTime === locator.endTime);
  const targets = block ? [
    ...block.positionCoverage.filter(p => p.missing > 0).map(p => ({ target: 'POSITION' as const, positionId: p.positionId, positionName:p.positionName,count:p.missing,label: `${p.positionName}: ${p.missing} needed` })),
    ...(block.gap && block.gap > 0 ? [{ target: 'STAFFING' as const,count:block.gap,label: `${block.gap} employees needed` }] : []),
    ...(block.requiresLead && !block.leadCovered ? [{ target: 'LEAD' as const,count:1,label: 'Shift lead needed' }] : []),
  ] : [];
  const current = block ? reportedCoverageState({ ...block, requiresLead: block.requiresLead && !block.leadCovered }) : undefined;
  const changed = !current || stable(current) !== stable(locator.reported);
  let currentLocator = refresh && current ? { ...locator, reported: current } : locator;
  const targetAvailable = targets.some(t => t.target === locator.target && (t.target !== 'POSITION' || t.positionId === locator.positionId));
  const status = !block || block.gap === null || block.requiresLead === null ? 'STALE' as const
    : block.covered ? 'RESOLVED' as const
    : changed && !refresh ? 'STALE' as const
    : locator.target === 'CHOOSE' ? 'CHOOSE' as const
    : !targetAvailable ? refresh && targets.length ? 'CHOOSE' as const : 'STALE' as const : 'READY' as const;
  if (status === 'CHOOSE') currentLocator = { ...currentLocator, target: 'CHOOSE', positionId: undefined };
  const designatedLead = !!(block?.requiresLead && !block.leadCovered) || currentLocator.target === 'LEAD';
  const candidates = status === 'READY' ? rankForPeriod(facts, currentLocator, location, designatedLead) : [];
  return { status, locator: currentLocator, block, targets, location, position: facts.positions.find(p => p.id === currentLocator.positionId), designatedLead, candidates, sourceVersion: sourceVersion(source), workspaceId: facts.workspace.id };
}

function coverageLedgerByEmployee(ledger: SchedulingSourceFacts['ledger']) {
  const byEmployee = new Map<string, SchedulingSourceFacts['ledger']>();
  for (const shift of ledger) {
    const rows = byEmployee.get(shift.employeeId) ?? [];
    rows.push(shift);
    byEmployee.set(shift.employeeId, rows);
  }
  return byEmployee;
}

function rankForPeriod(facts: SchedulingSourceFacts, locator: CoveragePeriod, location: ReturnType<typeof coverageLocation>, designatedLead: boolean, byEmployee?: ReturnType<typeof coverageLedgerByEmployee>) {
  const inputs = facts.employees.map(employee => {
    const employeeLedger = byEmployee ? byEmployee.get(employee.id) ?? [] : facts.ledger.filter(shift => shift.employeeId === employee.id);
    let priorUnderTargetWeeks = 0;
    if (employee.targetWeeklyHours !== undefined) for (let i = 1; i <= 3; i++) {
      const week = addDays(locator.weekStart, -i * 7);
      const minutes = employeeLedger.filter(s => !s.isCalloutApproved).reduce((sum, s) => sum + minutesInWorkweek(shiftPeriod(s), week), 0);
      if (minutes >= employee.targetWeeklyHours * 60) break;
      priorUnderTargetWeeks++;
    }
    return { employeeName: `${employee.firstName} ${employee.lastName}`, role: employee.role, primaryLocationId: employee.primaryLocationId, priorUnderTargetWeeks,
      rules: { candidate: { employeeId: employee.id, locationId: locator.locationId, date: locator.date, startTime: locator.startTime, endTime: locator.endTime, positionId: locator.positionId, isDesignatedLead: designatedLead },
        workspace: facts.workspace, location, position: facts.positions.find(p => p.id === locator.positionId), employee,
        existingShifts: byEmployee ? employeeLedger : facts.ledger, availability: employee.availability, weeklyAvailability: employee.weeklyAvailability,
        managementRestrictions: employee.managementRestrictions,
        availabilityExceptions: employee.availabilityExceptions, approvedTimeOff: employee.approvedTimeOff, operationalProfile: employee.operationalProfile, policy: facts.policy } };
  });
  return rankCoverageCandidates(inputs);
}

type Review = { version: 1; locator: CoverageRepairLocator; employeeId: string; actorEmployeeId: string; workspaceId: string; sourceVersion: string };
/** Untrusted retained review hint. Live authority, current exact gap and qualification are always checked independently. */
export function createCoverageRepairReview(source: GenerationSource, locator: CoverageRepairLocator, employeeId: string, proof: SessionMutationProof): string {
  assertManagementProof(proof, proof.employee.id);
  const result = deriveCoverageRepair(source, locator);
  if (result.status !== 'READY' || !result.candidates.some(c => c.employeeId === employeeId)) throw new CoverageRepairConflictError();
  return encodeCoverageRepairReview(result, employeeId, proof);
}

function encodeCoverageRepairReview(result: Pick<ReturnType<typeof deriveCoverageRepair>, 'locator'|'workspaceId'|'sourceVersion'>, employeeId: string, proof: SessionMutationProof) {
  const review: Review = {version:1,locator:result.locator,employeeId,actorEmployeeId:proof.employee.id,workspaceId:result.workspaceId,sourceVersion:result.sourceVersion};
  return Buffer.from(JSON.stringify(review)).toString('base64url');
}
export function decodeCoverageRepairReview(token: string, proof: SessionMutationProof): Review {
  try {
    assertManagementProof(proof, proof.employee.id);
    if (token.length > 16384) throw new Error();
    if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new Error();
    const review = JSON.parse(Buffer.from(token, 'base64url').toString());
    if (review.version !== 1 || review.actorEmployeeId !== proof.employee.id || typeof review.employeeId !== 'string' || !review.employeeId || typeof review.workspaceId !== 'string' || !/^[a-f0-9]{64}$/.test(review.sourceVersion)) throw new Error();
    return { ...review, locator: parseCoverageRepairLocator(JSON.stringify(review.locator)) };
  } catch { throw new CoverageRepairConflictError(); }
}
export function assertCoverageRepairReview(source: GenerationSource | undefined, token: string, proof: SessionMutationProof) {
  const review = decodeCoverageRepairReview(token, proof);
  if (!source || sourceVersion(source) !== review.sourceVersion) throw new CoverageRepairConflictError();
  const result = deriveCoverageRepair(source, review.locator);
  if (result.status !== 'READY' || result.workspaceId !== review.workspaceId || !result.candidates.some(c => c.employeeId === review.employeeId)) throw new CoverageRepairConflictError();
  return { ...review, result };
}

async function protectedSource(proof: SessionMutationProof, executor: SqlExecutor): Promise<GenerationSource> {
  assertManagementProof(proof, proof.employee.id);
  const {workspace}=await assertOperationalAccess(proof,{kind:'COMPANY'},executor);
  const guards=[...workspaceReadGuard(workspace),
    {text:'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE',values:[proof.employee.id]},
    ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'})];
  const results=await executor.transaction([...guards,
    {text:`SELECT ${generationSourceSql} AS source`,values:[]},
    ...operationalScopeStatements(proof,workspace,{kind:'COMPANY'})]);
  const source=(results[guards.length]?.[0] as {source?:GenerationSource}|undefined)?.source;
  if (!source) throw new CoverageRepairConflictError();
  return source;
}
export async function readCoverageRepair(locator: CoverageRepairLocator, proof: SessionMutationProof, refresh = false, executor: SqlExecutor = neonNotificationExecutor()) {
  const source = await protectedSource(proof, executor); const result = deriveCoverageRepair(source, locator, refresh);
  // Never return the source or server proof to page/form callers.
  return { ...result, candidates: result.candidates.map(c => ({ employeeId: c.employeeId, employeeName: c.employeeName, role: c.role, primaryLocationId: c.primaryLocationId, scheduledHours: c.scheduledHours, targetHours: c.targetHours, hoursNeeded: c.hoursNeeded, priorUnderTargetWeeks: c.priorUnderTargetWeeks,
    review: createCoverageRepairReview(source, result.locator, c.employeeId, proof) })) };
}
export type CoverageRepairSelection = {
  locator: CoverageRepairLocator;
  employeeId: string;
  employeeName: string;
  locationName: string;
  positionName?: string;
  isDesignatedLead: boolean;
  publication: 'DRAFT' | 'PUBLISHED';
  replaced: { employeeId: string; employeeName: string } | null;
  shift: { date: string; startTime: string; endTime: string; minutes: number };
  weekHours: { beforeMinutes: number; afterMinutes: number; targetMinutes: number | null };
  warnings: ValidationIssueCode[];
};

export async function readCoverageRepairSelection(token: string, proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor()): Promise<CoverageRepairSelection> {
  const source = await protectedSource(proof, executor); const review = assertCoverageRepairReview(source, token, proof);
  return projectCoverageSelection(source, review);
}

/** A gap can cover a segment of a released shift. Report a person only when
 * the current release or a removed published assignment identifies one. */
function replacedAssignee(source: GenerationSource, {locator,workspaceId}: Review, candidate: RankedCoverageCandidate): CoverageRepairSelection['replaced'] {
  const period = shiftPeriod(locator), previousDay = addDays(locator.date, -1);
  const matches = (shift: ShiftPeriodInput & { locationId: unknown; positionId?: unknown; isDesignatedLead?: unknown }) => {
    if (shift.locationId !== locator.locationId || (shift.date !== locator.date && shift.date !== previousDay) ||
        (locator.positionId && shift.positionId !== locator.positionId) || (locator.target === 'LEAD' && shift.isDesignatedLead !== true)) return false;
    const original = shiftPeriod(shift);
    return original.start <= period.start && period.end <= original.end;
  };
  const assignees = new Set(candidate.rules.existingShifts
    .filter(shift => shift.isCalloutApproved && matches(shift))
    .map(shift => shift.employeeId));

  const liveIds = new Set(source.shifts.map(shift => shift.id));
  const priorWeek = addDays(locator.weekStart, -7);
  const revisions = new Map(source.schedule_publication_revisions
    .filter(row => (row.workspace_id == null || row.workspace_id === workspaceId) && (row.week_start === locator.weekStart || row.week_start === priorWeek))
    .map(row => [row.id, Number(row.revision_number)]));
  const lastPublished = new Map<string, { row: GenerationSourceRow; revision: number }>();
  for (const row of source.schedule_publication_revision_shifts) {
    const id = row.source_shift_id, revision = revisions.get(row.revision_id);
    if (typeof id !== 'string' || !id || liveIds.has(id) || revision === undefined) continue;
    const previous = lastPublished.get(id);
    if (!previous || revision > previous.revision) lastPublished.set(id, { row, revision });
  }
  for (const { row } of lastPublished.values()) {
    if (typeof row.employee_id === 'string' && matches({ locationId: row.location_id, positionId: row.position_id,
      isDesignatedLead: row.is_designated_lead, date: String(row.date), startTime: String(row.start_time).slice(0, 5),
      endTime: String(row.end_time).slice(0, 5) })) assignees.add(row.employee_id);
  }
  if (assignees.size !== 1) return null;
  const [employeeId] = assignees;
  const employee = source.employees.find(row => row.id === employeeId && (row.workspace_id == null || row.workspace_id === workspaceId));
  if (typeof employee?.first_name !== 'string' || typeof employee.last_name !== 'string') return null;
  return { employeeId, employeeName: `${employee.first_name} ${employee.last_name}` };
}

function projectCoverageSelection(source: GenerationSource, review: ReturnType<typeof assertCoverageRepairReview>): CoverageRepairSelection {
  const candidate = review.result.candidates.find(c => c.employeeId === review.employeeId)!;
  const {locator} = review;
  const {date,startTime,endTime} = locator, period = shiftPeriod(locator);
  const hours = candidate.evaluation.projectedHours.find(week => week.weekStart === locator.weekStart);
  if (!hours) throw new CoverageRepairConflictError();
  const publication = source.schedules.find(s => s.location_id === locator.locationId && s.week_start === locator.weekStart)?.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';
  return {
    locator, employeeId: candidate.employeeId, employeeName: candidate.employeeName,
    locationName: review.result.location.shortName, positionName: review.result.position?.name,
    isDesignatedLead: review.result.designatedLead, publication,
    replaced: replacedAssignee(source, review, candidate),
    shift: {date,startTime,endTime,minutes:period.end-period.start},
    weekHours: {beforeMinutes:Math.round(hours.existingHours*60),afterMinutes:Math.round(hours.projectedHours*60),
      targetMinutes:hours.targetHours === undefined ? null : hours.targetHours*60},
    warnings: [...new Set(candidate.evaluation.warnings.map(issue => issue.code))],
  };
}

/** Recheck the original scope before and after reading, and again after projection.
 * The complete ledger remains server-private to check conflicts across locations. */
async function scopedCoverageRead<T>(
  proof: SessionMutationProof,
  locationId: string | undefined,
  load: (source: GenerationSource, locationIds: string[] | undefined, workspaceId: string) => T,
  executor: SqlExecutor = neonNotificationExecutor(),
  mode: 'LOCATIONS' | 'COMPANY' = 'LOCATIONS',
): Promise<OperationalRead<T>> {
  try {
    const requested = mode === 'COMPANY' ? {kind:'COMPANY' as const}
      : locationId === undefined ? undefined : {kind:'LOCATIONS' as const,locationIds:[locationId]};
    const access = await assertOperationalAccess(proof, requested, executor);
    if (access.scope.mode !== mode) return {state:'unavailable',reason:'access_denied'};
    const coverage = {kind:mode,locationIds:locationId === undefined ? access.scope.locationIds : [locationId]};
    const fence = operationalScopeStatements(proof, access.workspace, coverage, access.authority);
    const guards = [...workspaceReadGuard(access.workspace),
      {text:'SELECT id FROM employees WHERE id=$1 ORDER BY id FOR SHARE',values:[proof.employee.id]},
      ...fence];
    const rows = await executor.transaction([...guards, {text:`SELECT ${generationSourceSql} AS source`,values:[]}, ...fence]);
    const source = (rows[guards.length]?.[0] as {source?:GenerationSource}|undefined)?.source;
    if (!source) return {state:'unavailable',reason:'read_failed'};
    const data = load(source, mode === 'COMPANY' ? undefined : coverage.locationIds, access.workspace.id);
    await assertOriginalOperationalAccess(proof, access, executor);
    return {state:'ready',data,coverage,authority:access.authority,observedAt:access.observedAt,validForMs:access.validForMs};
  } catch (error) {
    if (isOperationalAuthorizationError(error)) return {state:'unavailable',reason:'access_denied'};
    if (error instanceof OperationalUnavailableError && error.reason === 'not_configured') return {state:'unavailable',reason:'not_configured'};
    return {state:'unavailable',reason:'read_failed'};
  }
}

export async function readScopedCoverageActions(proof: SessionMutationProof, weekStart: string, locationId?: string, executor?: SqlExecutor) {
  if (!isValidWeekStart(weekStart)) return {state:'unavailable' as const,reason:'access_denied' as const};
  return scopedCoverageRead(proof, locationId, (source, locationIds, workspaceId) => {
    const facts = coverageFacts(source, weekStart, workspaceId);
    const today = businessDate(new Date(), facts.workspace.timeZone);
    const gaps = coverageHealth(facts, weekStart, locationIds).coverageBlocks
      .filter(block => !block.covered && block.gap !== null && block.requiresLead !== null && block.date >= today)
      .map(block => ({...block,requiresLead:block.requiresLead && !block.leadCovered}));
    return buildManagerActionItems({weekStart,coverageGaps:gaps,availabilityDeadlineSet:true,coverageRulesConfigured:true})
      .filter(item => item.type === 'COVERAGE_GAP');
  }, executor);
}

export async function readScopedCoverageGaps(proof: SessionMutationProof, weekStart: string, locationId?: string, executor?: SqlExecutor) {
  const result = await readScopedCoverageActions(proof, weekStart, locationId, executor);
  if (result.state !== 'ready') return result;
  return { ...result, data: result.data.map(({id,title,detail,href,openPlaces}) => ({id,title,detail,href,openPlaces})) };
}

function safeCandidates(facts: SchedulingSourceFacts, locationId: string, candidates: ReturnType<typeof rankForPeriod>) {
  const allowed = new Set(facts.employees.filter(employee => facts.locations.some(location => location.id === employee.primaryLocationId) &&
    employee.eligibleLocationIds.includes(locationId)).map(employee => employee.id));
  return candidates.filter(candidate => allowed.has(candidate.employeeId));
}

function draftCover(source: GenerationSource, period: CoveragePeriod) {
  const schedule = source.schedules.find(row => row.location_id === period.locationId && row.week_start === period.weekStart);
  return !schedule || schedule.status === 'DRAFT';
}

export async function readScopedCoverageRepair(locator: CoverageRepairLocator, proof: SessionMutationProof, refresh: boolean, executor?: SqlExecutor) {
  return scopedCoverageRead(proof, locator.locationId, (source, _ids, workspaceId) => {
    const facts = coverageFacts(source, locator.weekStart, workspaceId);
    const location = coverageLocation(facts, locator);
    const review = deriveCoverageRepair(source, locator, refresh);
    const candidates = safeCandidates(facts,locator.locationId,review.candidates)
      .map(({employeeId,employeeName}): {employeeId:string;employeeName:string;review:string;scheduledHours?:never;targetHours?:never} =>
        ({employeeId,employeeName,review:encodeCoverageRepairReview(review,employeeId,proof)}));
    return {status:review.status,locator:review.locator,targets:review.targets,designatedLead:review.designatedLead,
      location:{shortName:location.shortName},position:review.position ? {name:review.position.name} : undefined,
      draft:draftCover(source,locator),candidates,
    };
  }, executor);
}

export async function readScopedCoverageSuggestions(period: CoveragePeriod, proof: SessionMutationProof, designatedLead: boolean, executor?: SqlExecutor) {
  return scopedCoverageRead(proof, period.locationId, (source, _ids, workspaceId) => {
    const facts = coverageFacts(source, period.weekStart, workspaceId), location = coverageLocation(facts, period);
    const candidates = safeCandidates(facts, period.locationId, rankForPeriod(facts, period, location, designatedLead));
    const positionName = candidates.length ? facts.positions.find(item => item.id === period.positionId && item.active)?.name : undefined;
    return {locationName:location.shortName,positionName,draft:draftCover(source,period),
      candidates:candidates.map(({employeeId,employeeName}) => ({employeeId,employeeName}))};
  }, executor);
}

export async function readScopedCoverageRepairSelection(token: string, proof: SessionMutationProof, executor?: SqlExecutor) {
  let locator;
  try { ({locator} = decodeCoverageRepairReview(token, proof)); }
  catch (error) {
    if (!(error instanceof CoverageRepairConflictError)) throw error;
    return {state:'unavailable' as const,reason:'access_denied' as const};
  }
  return scopedCoverageRead(proof, locator.locationId, (source, _ids, workspaceId) => {
    try {
      const review = assertCoverageRepairReview(source, token, proof);
      const facts = coverageFacts(source, locator.weekStart, workspaceId);
      if (review.workspaceId !== workspaceId || !safeCandidates(facts,locator.locationId,review.result.candidates).some(item => item.employeeId === review.employeeId)) {
        throw new OperationalAuthorizationError();
      }
      return {...projectCoverageSelection(source, review), draft:draftCover(source,locator)};
    } catch (error) {
      if (!(error instanceof CoverageRepairConflictError)) throw error;
      return null;
    }
  }, executor);
}

/** The iPhone's Coverage (Dec 10, 2026): the week's open places from today on, in every location the session may see,
 * each with the people the shared rules allow, ranked as Find cover ranks them. One read of the scheduling source.
 * A place missing a position is offered with that position; one missing a Lead is offered as a Lead shift. */
export async function readScopedCoverageWeek(proof: SessionMutationProof, weekStart: string, executor?: SqlExecutor) {
  if (proof.employee.role !== 'OWNER' || !isValidWeekStart(weekStart)) return {state:'unavailable' as const,reason:'access_denied' as const};
  return scopedCoverageRead(proof, undefined, (source, locationIds, workspaceId) => {
    const facts = coverageFacts(source, weekStart, workspaceId);
    const today = businessDate(new Date(), facts.workspace.timeZone);
    const byEmployee = coverageLedgerByEmployee(facts.ledger);
    const gaps = coverageHealth(facts, weekStart, locationIds).coverageBlocks
      .filter(block => !block.covered && block.gap !== null && block.requiresLead !== null && block.date >= today)
      .map(block => {
        const needsLead = !!block.requiresLead && !block.leadCovered;
        const position = block.positionCoverage.find(p => p.missing > 0);
        const period = {weekStart, locationId: block.locationId, date: block.date, startTime: block.startTime, endTime: block.endTime, positionId: position?.positionId};
        let candidates: ReturnType<typeof rankForPeriod> = [];
        try { candidates = safeCandidates(facts, block.locationId, rankForPeriod(facts, period, coverageLocation(facts, period), needsLead, byEmployee)); }
        catch (error) { if (!(error instanceof CoverageRepairConflictError)) throw error; }
        const location = facts.locations.find(l => l.id === block.locationId);
        return { key: block.key, locationId: block.locationId, locationName: location?.name ?? block.locationName, date: block.date,
          startTime: block.startTime, endTime: block.endTime, gap: block.gap ?? 0, needsLead,
          position: position ? {id: position.positionId, name: position.positionName, missing: position.missing} : undefined,
          draft: draftCover(source, period),
          candidates: candidates.map(c => ({employeeId: c.employeeId, employeeName: c.employeeName, scheduledHours: c.scheduledHours, targetHours: c.targetHours})) };
      });
    return { today, gaps };
  }, executor, 'COMPANY');
}
