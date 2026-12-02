import 'server-only';
import {listPositions} from './positions';
import {durationMinutes,weekDates,isValidWeekStart} from '../date-utils';
import {listPendingTimeOffRequests} from './requests';
import {listManagerPendingExchanges} from './exchanges';
import {listPendingCallouts} from './callouts';
import {listCoverageWindows,listEmployeeHourTargets,listLocationStaffingSettings} from './schedule-health';
import {listScheduleStatuses,listWeekShifts} from './schedules';
import {getWeekConfirmationReview} from './acknowledgements';
import {getAvailabilitySubmissionSummary} from './availability-submissions';
import {getWeekSettings} from './week-settings';
import {listEmployees,listLocations} from './employees';
import {getLatestPublicationRevision} from './publication-revisions';
import {calculateScheduleHealth} from '../scheduling/schedule-health';
import {calculateOpenShifts} from '../scheduling/open-shift-rule';
import {buildManagerDashboardStatus} from '../dashboard-status';
import {businessDate} from '../business-time';
import {buildManagerActionItems,buildCoverageActions,markUpcomingCoverage} from '../assistance/manager-actions';
import {getWorkspace,workspaceReadGuard} from './workspaces';
import {managementSessionStatements} from './management-session';
import {neonNotificationExecutor} from './notification-transactions';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor} from '../notifications/types';
import type { SchedulingActionCapture } from '../action-center/canonical-source';

async function admitScheduleRead(weekStart: string, proof: SessionMutationProof, executor: SqlExecutor) {
  if (!isValidWeekStart(weekStart)) throw Error('Invalid dashboard week');
  const workspace = await getWorkspace(executor);
  const guards = [
    ...workspaceReadGuard(workspace),
    {text: 'SELECT id FROM employees WHERE id=$1 FOR SHARE', values: [proof.employee.id]},
    ...managementSessionStatements(proof, proof.employee.id),
  ];
  await executor.transaction(guards);
  return { workspace, guards };
}

async function readWeekHealth(weekStart: string) {
  const [staffingSettings, employeeTargets, coverageWindows, healthShifts, positions] = await Promise.all([
    listLocationStaffingSettings(),
    listEmployeeHourTargets(),
    listCoverageWindows(),
    listWeekShifts({ weekStart, byBusinessWorkweek: true }),
    listPositions({ includeInactive: true }),
  ]);
  const healthInput: Parameters<typeof calculateScheduleHealth>[0] & {weekDates: string[]} = {
    positions,
    shifts: healthShifts.filter(shift => !shift.isCalloutApproved).map((shift) => ({
      id: shift.id,
      employeeId: shift.employeeId,
      employeeName: shift.employeeName,
      locationId: shift.locationId,
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      positionId: shift.positionId,
      isDesignatedLead: shift.isDesignatedLead,
    })),
    locations: staffingSettings.map((location) => ({
      id: location.locationId,
      name: location.locationName,
      minimumStaffPerShift: location.minimumStaffPerShift,
      requiresDesignatedLead: location.requiresDesignatedLead,
    })),
    employees: employeeTargets.map((employee) => ({
      id: employee.employeeId,
      name: employee.employeeName,
      eligibleLocationIds: employee.eligibleLocationIds,
      positionIds: employee.positionIds,
      role: employee.role,
      active: true,
      targetWeeklyHours: employee.targetWeeklyHours,
    })),
    coverageWindows,
    weekDates: weekDates(weekStart),
  };
  const health = calculateScheduleHealth(healthInput);
  // One meaning of open shift (Jose, Dec 2, 2026): places on a shift time nobody fills, the Schedule board's count.
  const openShifts = calculateOpenShifts(healthInput);
  return { health, openShifts, healthShifts, positions, employeeTargets, staffingSettings, coverageWindows };
}

type WeekHealth = ReturnType<typeof calculateScheduleHealth>;
type OpenShiftBlocks = ReturnType<typeof calculateOpenShifts>;

/** Open shifts (and a missing Lead or position on a shift time) for Home, Things to do, Schedule and reminders. */
function gapInputs(openShifts: OpenShiftBlocks) {
  return openShifts
      .filter((block) => !block.covered)
      .map((block) => ({
        key: block.key,
        locationId: block.locationId,
        locationName: block.locationName,
        date: block.date,
        startTime: block.startTime,
        endTime: block.endTime,
        gap: block.gap,
        positionCoverage: block.positionCoverage,
        requiresLead: block.requiresLead && !block.leadCovered,
      }));
}

function coverageTotals(health: WeekHealth) {
  return {
    all: health.coverageMinutes,
    byLocation: Object.fromEntries(health.locationCoverage.map(location => [location.locationId, location.coverageMinutes])),
  };
}

/** The Schedule grid consumes only staffing coverage. Use the dashboard's same business-week shifts, requirements and destinations. */
export async function loadScheduleWeekCoverage(weekStart: string, proof: SessionMutationProof, executor: SqlExecutor = neonNotificationExecutor()) {
  const { guards } = await admitScheduleRead(weekStart, proof, executor);
  const { health, openShifts } = await readWeekHealth(weekStart);
  const gaps = buildCoverageActions(weekStart, gapInputs(openShifts));
  await executor.transaction(guards);
  return { gaps, coverageMinutes: coverageTotals(health) };
}

async function loadManagerDashboardDataCore(weekStart:string,proof:SessionMutationProof,executor:SqlExecutor=neonNotificationExecutor(), capture?: (value: SchedulingActionCapture) => void){
 if(process.env.NODE_ENV!=='production')await (await import('../dev/inspection.server')).forceInspectionError('home-read');
 const {workspace, guards} = await admitScheduleRead(weekStart, proof, executor);
  const [
    shifts,
    scheduleStatuses,
    pendingTimeOff,
    pendingExchanges,
    pendingCallouts,
    confirmations,
    weekSettings,
    availabilitySubmissionSummary,
    employees,
    locations,
    latestRevision,
    { health, openShifts, healthShifts, positions, employeeTargets, staffingSettings, coverageWindows },
  ] = await Promise.all([
    listWeekShifts({ weekStart }),
    listScheduleStatuses(weekStart),
    listPendingTimeOffRequests(),
    listManagerPendingExchanges(),
    listPendingCallouts(),
    getWeekConfirmationReview(weekStart),
    getWeekSettings(weekStart),
    getAvailabilitySubmissionSummary(weekStart),
    listEmployees(),
    listLocations(),
    getLatestPublicationRevision(weekStart),
    readWeekHealth(weekStart),
  ]);

  const effectiveShifts = shifts.filter((shift) => !shift.isCalloutApproved);
  const shiftsByEmployee = new Map<string, typeof effectiveShifts>();
  for (const shift of effectiveShifts) {
    const employeeShifts = shiftsByEmployee.get(shift.employeeId) ?? [];
    employeeShifts.push(shift);
    shiftsByEmployee.set(shift.employeeId, employeeShifts);
  }

  const scheduleRoster = employees
    .filter((employee) => employee.active)
    .map((employee) => ({
      employeeId: employee.id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      eligibleLocationIds: employee.eligibleLocationIds,
      positionIds: employee.positionIds,
      role: employee.role,
      shifts: (shiftsByEmployee.get(employee.id) ?? []).map((shift) => ({
        id: shift.id,
        date: shift.date,
        startTime: shift.startTime,
        endTime: shift.endTime,
        positionId: shift.positionId,
      isDesignatedLead: shift.isDesignatedLead,
      })),
    }));

  const coverageRulesConfigured =
    staffingSettings.length > 0 &&
    staffingSettings.every((location) =>
      location.minimumStaffPerShift !== null && location.requiresDesignatedLead !== null && coverageWindows.some(
        (window) => window.locationId === location.locationId,
      ),
    );
  const hasPublishedSchedule = scheduleStatuses.some(
    (schedule) => schedule.status === "PUBLISHED",
  );

  const employeeNameMap = new Map(
    employeeTargets.map((employee) => [
      employee.employeeId,
      employee.employeeName,
    ]),
  );

  const actionInput: Parameters<typeof buildManagerActionItems>[0] = {
    weekStart,
    coverageGaps: gapInputs(openShifts),
    hourIssues: [
      ...health.hourBalances.flatMap((balance) =>
        balance.status === "ON_TARGET"
          ? []
          : [
              {
                employeeId: balance.employeeId,
                employeeName: balance.employeeName,
                kind: balance.status as "UNDER" | "OVER",
                scheduledHours: balance.scheduledHours,
                targetHours: balance.targetHours,
              },
            ],
      ),
      ...employeeTargets
        .filter((employee) => employee.targetWeeklyHours === undefined)
        .map((employee) => ({
          employeeId: employee.employeeId,
          employeeName: employee.employeeName,
          kind: "TARGET_MISSING" as const,
        })),
    ],
    pendingRequests: [
      ...pendingTimeOff.map((request) => ({
        id: request.id,
        kind: "TIME_OFF" as const,
        employeeName: request.employeeName,
        createdAt: request.createdAt,
      })),
      ...pendingExchanges.map((request) => ({
        id: request.id,
        kind: "EXCHANGE" as const,
        employeeName: request.requestedByName,
        createdAt: request.createdAt,
      })),
      ...pendingCallouts.map((request) => ({
        id: request.id,
        kind: "CALLOUT" as const,
        employeeName: request.employeeName,
        createdAt: request.createdAt,
      })),
    ],
    missingAvailability: availabilitySubmissionSummary.missingEmployeeIds.map(
      (employeeId) => ({
        employeeId,
        employeeName: employeeNameMap.get(employeeId) ?? employeeId,
      }),
    ),
    unacknowledgedEmployees: confirmations.filter(person => !person.confirmed).map(({employeeId}) => ({
      employeeId,
      employeeName: employeeNameMap.get(employeeId) ?? employeeId,
    })),
    availabilityDeadlineSet: Boolean(weekSettings?.availabilityDeadline),
    coverageRulesConfigured,
  };
  const managerActions = markUpcomingCoverage(buildManagerActionItems(actionInput),businessDate(new Date(),workspace.timeZone));

  const dashboard = buildManagerDashboardStatus({
    locations: health.locationCoverage,
    scheduleStatuses,
    underTargetCount: health.underTargetCount,
    overTargetCount: health.overTargetCount,
    unconfiguredTargetCount: health.unconfiguredTargetCount,
    pendingTimeOffCount: pendingTimeOff.length,
    pendingExchangeCount: pendingExchanges.length,
    pendingCalloutCount: pendingCallouts.length,
    scheduledEmployees: confirmations.length,
    acknowledgedEmployees: confirmations.filter(person => person.confirmed).length,
    hasPublishedSchedule,
    availabilityDeadlineSet: Boolean(weekSettings?.availabilityDeadline),
    coverageRulesConfigured,
    managerActions,
  });

  const dates = weekDates(weekStart);
  const coverageGaps = openShifts.filter((block) => !block.covered);
  const daySummaries = dates.map((date) => ({
    date,
    weekday: new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
      weekday: "short",
      timeZone: "UTC",
    }),
    day: String(Number(date.slice(-2))),
    shiftCount: effectiveShifts.filter((shift) => shift.date === date).length,
    gapCount: coverageGaps.filter((block) => block.date === date).length,
  }));

  const balanceMap = new Map(
    health.hourBalances.map((balance) => [balance.employeeId, balance]),
  );
  const hourRows = employeeTargets.map((employee) => {
    const balance = balanceMap.get(employee.employeeId);
    const scheduledHours = balance
      ? balance.scheduledHours
      : Math.round(
          (effectiveShifts
            .filter((shift) => shift.employeeId === employee.employeeId)
            .reduce(
              (sum, shift) =>
                sum + durationMinutes(shift.startTime, shift.endTime),
              0,
            ) /
            60) *
            100,
        ) / 100;

    return {
      employeeId: employee.employeeId,
      employeeName: employee.employeeName,
      role: employee.role,
      scheduledHours,
      targetHours: employee.targetWeeklyHours,
      status: balance
        ? balance.status
        : ("TARGET_MISSING" as const),
    };
  });


 await executor.transaction(guards);
 capture?.({ workspaceId: workspace.id, actorEmployeeId: proof.employee.id, weekStart, actionInput, healthShifts,
   positions, employeeTargets, staffingSettings, coverageWindows, pendingTimeOff, pendingExchanges, pendingCallouts,
   availabilityDeadline: weekSettings?.availabilityDeadline ?? null });
 // Nov 9, 2026: canonical coverage minutes (staffing, positions and lead apart), for the whole week and per location.
 const coverageMinutes=coverageTotals(health);
 const currentShifts = new Map(effectiveShifts.map(shift => [shift.id, shift]));
 const confirmationRows = confirmations.map(person => ({
   employeeId: person.employeeId, name: employeeNameMap.get(person.employeeId) ?? person.employeeId, confirmed: person.confirmed,
   shifts: person.shifts.map(shift => {
     const current = shift.id ? currentShifts.get(shift.id) : undefined;
     const sameAssignment = current?.employeeId === person.employeeId && current.locationId === shift.locationId;
     return { locationId: shift.locationId, shiftId: sameAssignment ? current.id : null };
   }),
 }));
 return {dashboard,locations,availabilitySubmissionSummary,coverageRulesConfigured,managerActions,scheduleRoster,daySummaries,hourRows,pendingTimeOff,pendingExchanges,pendingCallouts,latestRevision,coverageMinutes,confirmationRows};
}

// Internal only: not a protected F10 reader and not a public DTO extension.
export async function loadManagerDashboardData(weekStart:string,proof:SessionMutationProof,executor:SqlExecutor=neonNotificationExecutor()){
 return loadManagerDashboardDataCore(weekStart,proof,executor);
}
export async function loadManagerDashboardDataWithInternalCapture(weekStart:string,proof:SessionMutationProof,executor:SqlExecutor=neonNotificationExecutor()){
 const retained: {capture: SchedulingActionCapture | null} = {capture:null};
 const view = await loadManagerDashboardDataCore(weekStart,proof,executor,value => { retained.capture = value; });
 return { view, capture: retained.capture };
}
