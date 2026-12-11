import { afterEach, beforeEach, expect, it } from '@rstest/core';
import { createPunchFixture } from './clocker-punch-fixture';
import { exportOwnerHours } from '../../lib/native-api/owner-hours-export.server';
import { reportCsv } from '../../lib/reports/csv';
import { readReports } from '../../lib/reports/service';
import type { SessionMutationProof } from '../../lib/shift-changes/types';

// The hours export (Phase 2 Owner, Dec 7, 2026), end to end on an owned, disposable PostgreSQL with fictional people:
// the web's own Reports CSV. Nothing here touches an existing database.
let f: Awaited<ReturnType<typeof createPunchFixture>>;
const owner: SessionMutationProof = { employee: { id: 'c34-owner', role: 'OWNER', firstName: 'Owner', lastName: 'QA', primaryLocationId: 'loc-1' }, sessionTokenHash: 'a'.repeat(64) };
const employee: SessionMutationProof = { employee: { id: 'c34-a', role: 'EMPLOYEE', firstName: 'QA', lastName: 'Fictional', primaryLocationId: 'loc-1' }, sessionTokenHash: 'd'.repeat(64) };

beforeEach(async () => {
  f = await createPunchFixture({ companyAccess: true });
  await f.q(`INSERT INTO time_entries(id,employee_id,location_id,device_id,clock_in_at,clock_out_at,status,version)
    VALUES('HX-1','c34-a','loc-1',$1,'2026-09-22T12:00:00Z','2026-09-22T20:00:00Z','CLOCKED_OUT',1)`, [f.devices[0].device.id]);
  await f.q("INSERT INTO time_off_requests(id,employee_id,start_date,end_date,reason,status) VALUES('HX-TO','c34-a','2026-09-23','2026-09-23','PRIVATE EXPORT REASON','PENDING')");
});
afterEach(async () => { await f?.db.dispose(); });

it('exports the web\'s Reports CSV for the period, in either language, with the recorded hours and no private reason', async () => {
  const csv = await exportOwnerHours(owner, '2026-09-21', '2026-09-27', 'en', f.db.executor);
  if (!('csv' in csv)) throw Error(JSON.stringify(csv));
  expect(csv.filename).toBe('nevora-reports-2026-09-21-2026-09-27.csv');
  // Byte for byte the file the web downloads for the same period, apart from when each was read.
  const web = await readReports(owner, { startDate: '2026-09-21', endDate: '2026-09-27' }, f.db.executor);
  if (web.state !== 'ready') throw Error('web report unavailable');
  const strip = (text: string) => text.replace(/\d{4}-\d\d-\d\d[T ][\d:.]+(?:Z|[+-]\d\d(?::?\d\d)?)/g, 'T');
  expect(strip(csv.csv)).toBe(strip(reportCsv(web.report, 'en')));
  expect(csv.csv.startsWith('﻿')).toBe(true);
  expect(csv.csv).toContain('c34-a');
  expect(csv.csv).toContain('28800000000000');
  expect(csv.csv).not.toContain('PRIVATE EXPORT REASON');
  const es = await exportOwnerHours(owner, '2026-09-21', '2026-09-27', 'es', f.db.executor);
  expect('csv' in es && es.csv !== csv.csv).toBe(true);
});

it('takes 1 to 31 days in English or Spanish, and is Owner only', async () => {
  expect(await exportOwnerHours(owner, '2026-09-21', '2026-10-22', 'en', f.db.executor)).toEqual({ status: 400, body: { state: 'invalid' } });
  expect((await exportOwnerHours(owner, '2026-09-27', '2026-09-21', 'en', f.db.executor)).status).toBe(400);
  expect((await exportOwnerHours(owner, '2026-02-30', '2026-03-01', 'en', f.db.executor)).status).toBe(400);
  expect((await exportOwnerHours(owner, '2026-09-21', '2026-09-27', 'fr', f.db.executor)).status).toBe(400);
  expect(await exportOwnerHours(employee, '2026-09-21', '2026-09-27', 'en', f.db.executor)).toEqual({ status: 403, body: { state: 'denied' } });
  const oneDay = await exportOwnerHours(owner, '2026-09-22', '2026-09-22', 'en', f.db.executor);
  expect(oneDay.status).toBe(200);
});
