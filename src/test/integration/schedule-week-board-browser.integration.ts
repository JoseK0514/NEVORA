import { expect, it } from '@rstest/core';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedOwnedApp, TEST_PASSWORD } from './owned-app-fixture';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { createOwnedNextApp } from './owned-next-app';
import { withOwnedTestResources } from './owned-test-resources';
import { startOwnedTlsProxy } from './owned-tls-proxy';
import { businessDate } from '../../lib/business-time';
import { addDays, weekStartFor } from '../../lib/date-utils';

/** Week by shift (Jose, Nov 29, 2026), with Jose's example: Main Office 6:00 AM – 2:30 PM and 2:30 – 8:00 PM with two
 * people each, West Office 7:00 AM – 3:00 PM and 3:00 – 9:00 PM with one each. Fictional people and shifts only. */
it('shows shift times with their people, open seats, the week warning, By person and Fill the week', async () => {
  const evidence = process.env.NEVORA_SHIFT_TIMES_EVIDENCE;
  if (!evidence) throw Error('Select an external shift times evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const q = async (text: string, values: unknown[] = []) => (await app.database.executor.query({ text, values })) as Record<string, unknown>[];
    const week = weekStartFor(businessDate(new Date(), 'America/Puerto_Rico'));
    await q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
      ('WK-LUIS','Luis','Torres','555-0201','EMPLOYEE','loc-1'),('WK-ANA','Ana','Colón','555-0202','EMPLOYEE','loc-1'),
      ('WK-JAMES','James','Ortiz','555-0203','EMPLOYEE','loc-1'),('WK-ELENA','Elena','Ruiz','555-0205','EMPLOYEE','loc-1'),('WK-SOFIA','Sofía','Méndez','555-0204','EMPLOYEE','loc-2')`);
    // Only Jose's shift times: the fixture's all-day windows are removed first.
    await q('DELETE FROM location_coverage_windows');
    // Elena can work at Main Office and is available every day, so Who can cover offers her.
    await q("INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('WK-ELENA','loc-1')");
    for (let day = 0; day < 7; day++) await q("INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) VALUES($1,'WK-ELENA',$2,'00:00','24:00')", [`wk-elena-${day}`, day]);
    for (const [location, start, end, people] of [['loc-1', '06:00', '14:30', 2], ['loc-1', '14:30', '20:00', 2], ['loc-2', '07:00', '15:00', 1], ['loc-2', '15:00', '21:00', 1]] as const)
      for (const day of [0, 1, 2, 3, 4, 5, 6])
        await q('INSERT INTO location_coverage_windows(id,location_id,day_of_week,start_time,end_time,minimum_staff) VALUES($1,$2,$3,$4,$5,$6)', [`wk-${location}-${start}-${day}`, location, day, start, end, people]);
    await q("INSERT INTO schedules(id,location_id,week_start,status,created_by) VALUES('wk-s1','loc-1',$1,'DRAFT','QAOWNER'),('wk-s2','loc-2',$1,'DRAFT','QAOWNER')", [week]);
    // The company's week can start on Sunday or Monday; the shifts go on the week's Tuesday either way.
    const tue = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(week, n)).find(date => new Date(`${date}T12:00:00Z`).getUTCDay() === 2)!;
    for (const [id, schedule, employee, start, end] of [['wk-1', 'wk-s1', 'WK-LUIS', '06:00', '14:30'], ['wk-2', 'wk-s1', 'WK-ANA', '06:00', '14:30'], ['wk-3', 'wk-s1', 'WK-JAMES', '14:30', '20:00'], ['wk-4', 'wk-s2', 'WK-SOFIA', '07:00', '15:00']] as const)
      await q('INSERT INTO shifts(id,schedule_id,employee_id,date,start_time,end_time) VALUES($1,$2,$3,$4,$5,$6)', [id, schedule, employee, tue, start, end]);
    const proxy = await startOwnedTlsProxy({ [OWNED_COLLAB_ORIGIN]: app.url });
    defer(() => proxy.close());
    for (const [engine, width, height] of [['chromium', 1440, 900], ['webkit', 390, 844]] as const) {
      const browser = await runtime[engine].launch();
      try {
        const page = await browser.newPage({ proxy: { server: proxy.server }, ignoreHTTPSErrors: true, serviceWorkers: 'block', viewport: { width, height }, reducedMotion: 'reduce' });
        page.setDefaultTimeout(25000);
        const errors: string[] = [];
        page.on('pageerror', (error: Error) => { if (!/due to access control checks/.test(error.message)) errors.push(error.message); });
        await page.goto(OWNED_COLLAB_ORIGIN + '/login');
        await page.getByLabel('Employee ID', { exact: true }).fill('QAOWNER');
        await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.waitForURL((url: URL) => url.pathname === '/app');
        await page.goto(`${OWNED_COLLAB_ORIGIN}/app/schedule?week=${week}`);
        if (width > 1000) {
          const grid = page.locator('table.swb__grid');
          await grid.locator('th.swb__lab', { hasText: '6:00 AM – 2:30 PM' }).getByText('2 people', { exact: true }).waitFor();
          await grid.locator('th.swb__lab', { hasText: '3:00 PM – 9:00 PM' }).getByText('1 person', { exact: true }).waitFor();
          // Tuesday: the morning is full, the afternoon has one of two, the West morning is full, the West evening is open.
          expect(await grid.locator('a.swb-p').count()).toBe(4);
          const seats = await grid.locator('a.swb-open').evaluateAll((links: Element[]) => links.map(link => link.getAttribute('aria-label') ?? ''));
          expect(seats.filter((label: string) => label.includes('Tuesday'))).toEqual(['1 open seat, 2:30 PM – 8:00 PM, Tuesday, Main Office. Find people', '1 open seat, 3:00 PM – 9:00 PM, Tuesday, West Office. Find people']);
          await page.locator('.swb-warn').getByText(/shifts still need people$/).waitFor();
          await page.screenshot({ path: `${evidence}/week-${engine}-${width}.png`, fullPage: true });
          // Who can cover: the open afternoon seat opens the sheet over the week; Elena is free and is assigned with one tap.
          await page.getByRole('link', { name: /^1 open seat, 2:30 PM – 8:00 PM, Tuesday/ }).click();
          const cover = page.getByRole('dialog');
          await cover.getByRole('radio', { name: /Elena Ruiz/ }).check();
          await page.screenshot({ path: `${evidence}/cover-${engine}-${width}.png` });
          await cover.getByRole('button', { name: 'Assign Elena' }).click();
          // A new shift in a draft week reads "Elena Ruiz, draft".
          await grid.getByRole('link', { name: /^Elena Ruiz/ }).waitFor();
          expect((await q("SELECT count(*)::int AS n FROM shifts WHERE employee_id='WK-ELENA' AND date=$1 AND start_time='14:30' AND end_time='20:00'", [tue]))[0].n).toBe(1);
          expect(await page.getByRole('link', { name: /^1 open seat, 2:30 PM – 8:00 PM, Tuesday/ }).count()).toBe(0);
          // By person keeps the people grid one tap away, and By shift comes back.
          await page.getByRole('link', { name: 'By person', exact: true }).click();
          await page.locator('table.cm-grid').waitFor();
          await page.getByRole('link', { name: 'By shift', exact: true }).click();
          await grid.waitFor();
        } else {
          await page.getByRole('button', { name: /^Tue/ }).first().click();
          const day = page.locator('.swd');
          await day.getByText('Morning · 6:00 AM – 2:30 PM', { exact: true }).waitFor();
          // The desktop pass assigned Elena, so Tuesday's afternoon is full; West's evening is still open.
          await day.getByText('2 of 2', { exact: true }).first().waitFor();
          await day.getByText('0 of 1', { exact: true }).waitFor();
          await day.getByRole('link', { name: /^1 open seat, 3:00 PM – 9:00 PM/ }).click();
          const cover = page.getByRole('dialog');
          await cover.getByRole('heading', { name: /3:00 PM – 9:00 PM/ }).waitFor();
          await cover.getByText(/Nobody is available|Elena Ruiz/).first().waitFor();
          await page.screenshot({ path: `${evidence}/cover-${engine}-${width}.png` });
          await cover.getByRole('button', { name: 'Close' }).click();
          await page.screenshot({ path: `${evidence}/week-${engine}-${width}.png`, fullPage: true });
        }
        // Fill the week opens one sheet with its choices; closing it changes nothing.
        await page.getByRole('button', { name: 'Fill the week' }).first().click();
        const sheet = page.getByRole('dialog');
        await sheet.getByRole('radio', { name: /Use shift times/ }).waitFor();
        expect(await sheet.getByRole('radio', { name: /Use shift times/ }).isChecked()).toBe(true);
        await sheet.getByRole('radio', { name: /Copy last week/ }).check();
        await sheet.getByRole('button', { name: 'Fill the week' }).and(page.locator(':enabled')).waitFor();
        await page.screenshot({ path: `${evidence}/fill-${engine}-${width}.png` });
        await sheet.getByRole('button', { name: 'Close' }).click();
        await sheet.waitFor({ state: 'hidden' });
        expect((await q("SELECT count(*)::int AS n FROM shifts WHERE id LIKE 'wk-%'"))[0].n).toBe(4); // Fill the week closed without filling
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      } finally { await browser.close(); }
    }
  });
});
