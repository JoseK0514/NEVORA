import {beforeEach, expect, it, rs} from '@rstest/core';
import {managementProof} from '@/test/fixtures/management';
import {hasScheduleReceipt, rememberScheduleReceipt} from './route-receipt.server';

const store = rs.hoisted(() => new Map<string, string>());
rs.mock('@/lib/workspace-routing/cookies.server', () => ({workspaceCookies: async () => ({
  get: (name: string) => ({value: store.get(name)}),
  set: (name: string, value: string) => store.set(name, value),
})}));
beforeEach(() => store.clear());

it('keeps independent committed redirects verifiable only in their original session, place, week and deadline', async () => {
  const proof = managementProof('owner');
  const hints = {week:'2026-11-23', location:'west', day:'2026-11-24', updated:'1'};
  const deleted = {...hints, updated:undefined, deleted:'1'};
  const start = Date.now();
  rs.spyOn(Date, 'now').mockReturnValue(start);
  try {
    expect(await hasScheduleReceipt(proof, hints)).toBe(false);
    const destination = '/app/schedule?week=2026-11-23&location=west&day=2026-11-24&updated=1#schedule-employee-TEST';
    expect(await rememberScheduleReceipt(proof, destination)).toBe(destination);
    await rememberScheduleReceipt(proof, destination.replace('updated=1', 'deleted=1'));
    expect(await hasScheduleReceipt(proof, hints)).toBe(true);
    expect(await hasScheduleReceipt(proof, deleted)).toBe(true);
    expect(await hasScheduleReceipt(proof, {...hints, location:'east'})).toBe(false);
    expect(await hasScheduleReceipt(proof, {...hints, week:'2026-11-30'})).toBe(false);
    expect(await hasScheduleReceipt({...proof, sessionTokenHash:'b'.repeat(64)}, hints)).toBe(false);
    rs.mocked(Date.now).mockReturnValue(start + 180_000);
    expect(await hasScheduleReceipt(proof, hints)).toBe(false);
  } finally { rs.restoreAllMocks(); }
});
