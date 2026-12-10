import { compareEmployeeFairness } from './generation/fairness';
import { weekStartFor } from '../date-utils';
import type { GenerationEmployee, GenerationAssignment } from './generation/types';
import { affectedWorkweeks, shiftPeriod } from './periods';
import { validateShift, type ValidateShiftInput } from "./validate-shift";
export type CoverageCandidateInput = {
    employeeName: string;
    role?: string;
    primaryLocationId?: string;
    priorUnderTargetWeeks: number;
    rules: ValidateShiftInput;
};
export type RankedCoverageCandidate = CoverageCandidateInput & {
    employeeId: string;
    scheduledHours: number;
    targetHours?: number;
    hoursNeeded: number;
    evaluation: ReturnType<typeof validateShift>;
};
// Preference ordering only. Eligibility always comes from the shared rules.
// No offers, assignments or approvals are performed here.
export function rankCoverageCandidates(candidates: CoverageCandidateInput[]): RankedCoverageCandidate[] {
    const eligible = candidates
        .map((candidate) => {
        const evaluation = validateShift({
            ...candidate.rules,
            mode: "AUTOMATIC",
        });
        const scheduledHours = evaluation.projectedHours[0]?.existingHours ?? 0;
        const targetHours = candidate.rules.employee.targetWeeklyHours;
        return {
            ...candidate,
            employeeId: candidate.rules.candidate.employeeId,
            evaluation,
            scheduledHours,
            targetHours,
            hoursNeeded: targetHours === undefined
                ? 0
                : Math.max(0, Math.round((targetHours - scheduledHours) * 100) / 100),
        };
    })
        .filter((candidate) => candidate.evaluation.eligible);
    if (eligible.length < 2) return eligible;
    const employees = new Map(eligible.map(c => [c.employeeId, {
        id: c.employeeId, firstName: c.employeeName, lastName: '', phone: '', primaryLocationId: c.primaryLocationId ?? '',
        ...c.rules.employee, positionIds: [...c.rules.employee.positionIds], eligibleLocationIds: [...c.rules.employee.eligibleLocationIds],
        availability: c.rules.availability, weeklyAvailability: c.rules.weeklyAvailability ?? [],
        availabilityExceptions: c.rules.availabilityExceptions ?? [], approvedTimeOff: c.rules.approvedTimeOff,
    } satisfies GenerationEmployee]));
    const ledgers = new Map(eligible.map(c => [c.employeeId, c.rules.existingShifts
        .filter(shift => shift.employeeId === c.employeeId)
        .map((shift, index):GenerationAssignment => ({
            ...shift, id: shift.id ?? `candidate-${index}`, scheduleId: '', scheduleStatus: 'PUBLISHED',
            hasExchangeHistory: false, hasCalloutHistory: false, hasPublicationHistory: false,
        }))]));
    const confirmedEmployeeIds = new Set(candidates.filter(c => affectedWorkweeks(shiftPeriod(c.rules.candidate))
        .every(week => c.rules.weeklyAvailability?.some(w => w.weekStart === week && w.submitted))).map(c => c.rules.candidate.employeeId));
    const employeeIds = candidates.map(c => c.rules.candidate.employeeId);
    return eligible.sort((a, b) =>
        compareEmployeeFairness(employees.get(a.employeeId)!, employees.get(b.employeeId)!, {
            weekStart: weekStartFor(a.rules.candidate.date),
            ledger: [...ledgers.get(a.employeeId)!, ...ledgers.get(b.employeeId)!], confirmedEmployeeIds, employeeIds,
        }));
}
