import { isValidWeekStart } from '@/lib/date-utils';

/**
 * Coverage for the Owner's iPhone (Dec 10, 2026): the week's open places from today on, by location, each with up to
 * five people who could fill it, ranked as the web's Find cover ranks them. Filling one is an ordinary new shift through
 * the phone's existing POST /owner/schedule/weeks/{week}/shifts, which checks every rule again.
 */

export type CoverageGapSource = {
  key: string; locationId: string; locationName: string; date: string; startTime: string; endTime: string;
  gap: number; needsLead: boolean; position?: { id: string; name: string; missing: number }; draft: boolean;
  candidates: { employeeId: string; employeeName: string; scheduledHours: number; targetHours?: number }[];
};

export const CANDIDATES_SHOWN = 5;
/** A Monday "2026-12-07", as the schedule routes take it. */
export const isCoverageWeek = (value: string) => isValidWeekStart(value);

/** How many people a place still needs: its staffing gap, else the missing position, else the one Lead. */
const places = (g: CoverageGapSource) => Math.max(g.gap, g.position?.missing ?? 0, g.needsLead ? 1 : 0);

export function projectCoverage(gaps: readonly CoverageGapSource[]) {
  const byLocation = new Map<string, { id: string; name: string; gaps: unknown[] }>();
  const sorted = [...gaps].sort((a, b) => a.locationName.localeCompare(b.locationName) || a.locationId.localeCompare(b.locationId)
    || a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
  for (const g of sorted) {
    const location = byLocation.get(g.locationId) ?? { id: g.locationId, name: g.locationName, gaps: [] };
    location.gaps.push({
      id: g.key, date: g.date, startTime: g.startTime, endTime: g.endTime, openPlaces: places(g), needsLead: g.needsLead,
      positionId: g.position?.id ?? null, positionName: g.position?.name ?? null, published: !g.draft,
      candidates: g.candidates.slice(0, CANDIDATES_SHOWN).map(c => ({
        employeeId: c.employeeId, name: c.employeeName, scheduledHours: c.scheduledHours, targetHours: c.targetHours ?? null,
      })),
      moreCandidates: Math.max(0, g.candidates.length - CANDIDATES_SHOWN),
    });
    byLocation.set(g.locationId, location);
  }
  return [...byLocation.values()];
}
