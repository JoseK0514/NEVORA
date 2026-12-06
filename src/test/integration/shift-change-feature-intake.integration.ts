import { expect, it, rs } from '@rstest/core';
import { randomUUID } from 'node:crypto';
import { createDisposableExchangeDatabase } from './local-postgres';
import { fixtureShift, proof, seedShiftChanges } from './shift-change-fixture';
import { reviewedFixtureSource } from './shift-change-api';
import { readEmployeeExchange } from '../../lib/data/employee-exchange.server';
import { readEmployeePlanning } from '../../lib/data/employee-planning.server';
import { executeShiftChange } from '../../lib/data/shift-changes';
import { createTimeOffRequest, reviewTimeOffRequest } from '../../lib/data/requests';
import { readActivePresentation, saveWorkspacePresentation } from '../../lib/workspace-presentation/service';

rs.mock('server-only', () => ({}));

it('lets the Owner close intake while scoped decisions, replay, and previously saved team terms survive', async () => {
  const db = await createDisposableExchangeDatabase({mode: 'current-runtime'});
  try {
    const ex = db.executor;
    await seedShiftChanges(ex, {companyAccess: true});
    await fixtureShift(ex, 'offered', 'e1', '2035-10-02');
    await fixtureShift(ex, 'other', 'e2', '2035-10-03');
    const source = await fixtureShift(ex, 'swap-source', 'e1', '2035-10-04');
    const target = await fixtureShift(ex, 'swap-target', 'e2', '2035-10-05');
    const swap = await executeShiftChange(proof('e1'), {kind:'PROPOSE_SWAP', operationId:randomUUID(), ...source,
      targetShiftId:target.sourceShiftId, targetEpisodeId:target.sourceEpisodeId, targetTermsFingerprint:target.sourceTermsFingerprint}, ex);
    if (swap.status !== 'pending') throw Error('Missing pending swap');
    const report = await executeShiftChange(proof('e1'), {kind: 'SUBMIT_CALLOUT', operationId: randomUUID(),
      ...await reviewedFixtureSource(ex, 'offered'), reasonCode: 'ILLNESS'}, ex);
    expect(report.status).toBe('pending');
    if (report.status !== 'pending') throw Error('Missing pending report');
    const leave = {employeeId:'e1', proof:proof('e1'), requestId:randomUUID(), startDate:'2035-10-07', endDate:'2035-10-07'};
    await createTimeOffRequest(leave, ex);
    const words = await saveWorkspacePresentation(proof('owner'), {section:'words', preset:'retail', expectedRevision:0, operationId:randomUUID()}, ex);
    const close = {section:'modules', disabled:['timeOff','marketplace'], expectedRevision:words.revision, operationId:randomUUID()};
    await expect(saveWorkspacePresentation(proof('e2'), close, ex)).rejects.toThrow();
    const saved = await saveWorkspacePresentation(proof('owner'), close, ex);
    expect((await saveWorkspacePresentation(proof('owner'), close, ex)).revision).toBe(saved.revision);
    expect(await readActivePresentation('workspace-fuel', ex)).toMatchObject({words:'retail', modules:{timeOff:false,marketplace:false}});
    await expect(createTimeOffRequest({...leave,requestId:randomUUID()}, ex)).rejects.toThrow(/feature_intake_closed:timeOff/);
    const existing = await readEmployeeExchange(proof('e2'), ex, swap.requestId);
    expect(existing).toMatchObject({state:'ready',enabled:true,detail:{summary:{id:swap.requestId}}});
    expect(await readEmployeePlanning(proof('e1'), ex, 'timeoff', leave.requestId)).toMatchObject({state:'ready',enabled:true,data:{requests:[{id:leave.requestId}]}});
    expect(await readEmployeePlanning(proof('e1'), ex, 'timeoff', 'new')).toMatchObject({state:'ready',enabled:false});
    const answer = {kind:'DECLINE' as const, operationId:randomUUID(), requestId:swap.requestId, expectedRevision:swap.revision};
    expect((await executeShiftChange(proof('e3'), answer, ex)).status).not.toBe('closed');
    expect((await executeShiftChange(proof('e2'), {...answer,operationId:randomUUID()}, ex)).status).toBe('closed');
    const nextOffer = {kind:'OFFER_COVERAGE' as const,operationId:randomUUID(),...await reviewedFixtureSource(ex, 'other')};
    expect((await executeShiftChange(proof('e2'), nextOffer, ex)).status).toBe('unavailable');
    expect(await reviewTimeOffRequest({proof:proof('owner'), managerId:'owner',requestId:leave.requestId,status:'APPROVED'}, ex)).toBe(true);
    const decide = {kind:'APPROVE_CALLOUT' as const,operationId:randomUUID(),requestId:report.requestId,expectedRevision:report.revision};
    expect((await executeShiftChange(proof('owner'), decide, ex)).status).toBe('completed');
    expect(await ex.query({text:'SELECT id FROM shift_exchanges WHERE linked_callout_id=$1',values:[report.requestId]})).toHaveLength(1);
    await saveWorkspacePresentation(proof('owner'), {...close,operationId:randomUUID(),expectedRevision:saved.revision,disabled:[]}, ex);
    expect((await executeShiftChange(proof('e2'), nextOffer, ex)).status).toBe('pending');
  } finally { await db.dispose(); }
});
