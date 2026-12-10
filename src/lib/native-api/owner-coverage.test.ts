import { expect, it } from '@rstest/core';
import { isCoverageWeek, projectCoverage, type CoverageGapSource } from './owner-coverage';

const gap = (over: Partial<CoverageGapSource>): CoverageGapSource => ({
  key: 'k', locationId: 'loc-1', locationName: 'Plaza', date: '2026-12-11', startTime: '09:00', endTime: '17:00',
  gap: 1, needsLead: false, draft: true, candidates: [], ...over,
});

it('takes only a week start', () => {
  expect(isCoverageWeek('2026-12-07')).toBe(true);
  expect(isCoverageWeek('2026-12-08')).toBe(false);
  expect(isCoverageWeek('../x')).toBe(false);
});

it('groups places by location in day and time order, with the places each still needs', () => {
  const list = projectCoverage([
    gap({ key: 'b2', locationId: 'loc-2', locationName: 'Bayamón', date: '2026-12-12', gap: 0, needsLead: true }),
    gap({ key: 'p2', date: '2026-12-12', startTime: '06:00', gap: 0, position: { id: 'cook', name: 'Cook', missing: 2 } }),
    gap({ key: 'p1', gap: 3, draft: false }),
  ]);
  expect(list.map(l => [l.id, (l.gaps as { id: string }[]).map(g => g.id)])).toEqual([['loc-2', ['b2']], ['loc-1', ['p1', 'p2']]]);
  expect(list[0].gaps[0]).toMatchObject({ openPlaces: 1, needsLead: true, positionId: null, published: false });
  expect(list[1].gaps[0]).toMatchObject({ openPlaces: 3, published: true });
  expect(list[1].gaps[1]).toMatchObject({ openPlaces: 2, positionId: 'cook', positionName: 'Cook' });
});

it('sends the five best-ranked people in order and says how many more there are', () => {
  const candidates = Array.from({ length: 7 }, (_, i) => ({ employeeId: `E${i}`, employeeName: `Person ${i}`, scheduledHours: i * 4, targetHours: i === 0 ? undefined : 32 }));
  const [location] = projectCoverage([gap({ candidates })]);
  const sent = location.gaps[0] as { candidates: { employeeId: string; targetHours: number | null }[]; moreCandidates: number };
  expect(sent.candidates.map(c => c.employeeId)).toEqual(['E0', 'E1', 'E2', 'E3', 'E4']);
  expect(sent.candidates[0].targetHours).toBeNull();
  expect(sent.moreCandidates).toBe(2);
});
