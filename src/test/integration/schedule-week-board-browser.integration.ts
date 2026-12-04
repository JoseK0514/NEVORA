import { expect, it } from '@rstest/core';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedOwnedApp, seedOwnedScenario, TEST_PASSWORD } from './owned-app-fixture';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { createOwnedNextApp } from './owned-next-app';
import { withOwnedTestResources } from './owned-test-resources';
import { startOwnedTlsProxy } from './owned-tls-proxy';
import { businessDate } from '../../lib/business-time';
import { addDays, weekStartFor } from '../../lib/date-utils';
import { movePlanOpening, previewBuildWeek, readBuildWeek, saveBuildWeek } from '../../lib/data/build-week.server';
import { fixtureProof } from './shift-change-api';

/** Week by shift (Jose, Nov 29, 2026), with Jose's example: Main Office 6:00 AM – 2:30 PM and 2:30 – 8:00 PM with two
 * people each, West Office 7:00 AM – 3:00 PM and 3:00 – 9:00 PM with one each. Fictional people and shifts only. */
it('shows the same weekly coverage on desktop and phone alongside the shift board', async () => {
  const evidence = process.env.NEVORA_SHIFT_TIMES_EVIDENCE;
  if (!evidence) throw Error('Select an external shift times evidence directory.');
  const runtimeRequire = createRequire(resolve('tools/ci-browser-runtime/package.json'));
  const runtime = runtimeRequire('playwright');
  const axeSource = await readFile(runtimeRequire.resolve('axe-core/axe.min.js'), 'utf8');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const q = async (text: string, values: unknown[] = []) => (await app.database.executor.query({ text, values })) as Record<string, unknown>[];
    const today = businessDate(new Date(), 'America/Puerto_Rico');
    const week = weekStartFor(addDays(today, 7));
    await q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
      ('WK-LUIS','Luis','Torres','555-0201','EMPLOYEE','loc-1'),('WK-ANA','Ana','Colón','555-0202','EMPLOYEE','loc-1'),
      ('WK-JAMES','James','Ortiz','555-0203','EMPLOYEE','loc-1'),('WK-ELENA','Elena','Ruiz','555-0205','EMPLOYEE','loc-1'),('WK-SOFIA','Sofía','Méndez','555-0204','EMPLOYEE','loc-2'),('WK-MAYA','Maya','Cruz','555-0206','EMPLOYEE','loc-2')`);
    // Only Jose's shift times: the fixture's all-day windows are removed first.
    await q('DELETE FROM location_coverage_windows');
    // Elena covers Main Office and Maya covers West Office. Both are free for the tested shifts.
    await q("INSERT INTO employee_location_eligibility(employee_id,location_id) VALUES('WK-ELENA','loc-1'),('WK-MAYA','loc-2')");
    for (const worker of ['WK-ELENA','WK-MAYA'])
      for (let day = 0; day < 7; day++) await q("INSERT INTO availability_windows(id,employee_id,day_of_week,start_time,end_time) VALUES($1,$2,$3,'00:00','24:00')", [worker+'-'+day,worker,day]);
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
        const print = page.locator('section.schedule-print');
        await print.waitFor({ state: 'attached' });
        expect(await print.isVisible()).toBe(false);
        await page.emulateMedia({ media: 'print' });
        await print.getByText('Luis Torres', { exact: true }).waitFor();
        expect(await page.locator('.c-page.c-sched > header.c-title').isVisible()).toBe(false);
        await page.emulateMedia({ media: 'screen' });
        await print.waitFor({ state: 'hidden' });
        if (width > 1000) {
          const grid = page.locator('table.swb__grid');
          await grid.getByRole('columnheader', { name: /Tue.*2 open shifts/ }).waitFor();
          await grid.locator('th.swb__lab', { hasText: '6:00 AM – 2:30 PM' }).getByText('Needs 2', { exact: true }).waitFor();
          await grid.locator('th.swb__lab', { hasText: '3:00 PM – 9:00 PM' }).getByText('Needs 1', { exact: true }).waitFor();
          // Tuesday: the morning is full, the afternoon has one of two, the West morning is full, the West evening is open.
          expect(await grid.locator('a.swb-p').count()).toBe(4);
          const seats = await grid.locator('a.swb-open').evaluateAll((links: Element[]) => links.map(link => link.getAttribute('aria-label') ?? ''));
          expect(seats.filter((label: string) => label.includes('Tuesday'))).toEqual(['1 open shift, 2:30 PM – 8:00 PM, Tuesday, Main Office. Find people', '1 open shift, 3:00 PM – 9:00 PM, Tuesday, West Office. Find people']);
          const coverage = page.locator('details.swb-coverage:visible');
          const summary = coverage.locator('summary');
          await summary.getByText('Coverage this week', { exact: true }).waitFor();
          await summary.getByText('26 shifts · 38 open shifts', { exact: true }).waitFor();
          expect(await coverage.getByRole('list', { name: 'Main Office' }).count()).toBe(0);
          await summary.press('Enter');
          const main = coverage.getByRole('list', { name: 'Main Office' });
          const west = coverage.getByRole('list', { name: 'West Office' });
          expect(await main.getByRole('listitem').count()).toBe(13);
          expect(await west.getByRole('listitem').count()).toBe(13);
          await main.getByText('2 open shifts', { exact: true }).first().waitFor();
          const coverageLink = main.getByRole('link', { name: /2:30 PM – 8:00 PM, Tuesday/ });
          await coverageLink.press('Enter');
          await page.getByRole('dialog').getByRole('heading', { name: /2:30 PM – 8:00 PM/ }).waitFor();
          await page.keyboard.press('Escape');
          await page.getByRole('dialog').waitFor({ state: 'hidden' });
          expect(await coverageLink.evaluate((element: Element) => element === document.activeElement)).toBe(true);
          await page.screenshot({ path: `${evidence}/coverage-${engine}-${width}.png` });
          await summary.press('Enter');
          await page.screenshot({ path: `${evidence}/week-${engine}-${width}.png`, fullPage: true });
          // Who can cover: the open afternoon seat opens the sheet over the week; Elena is free and is assigned with one tap.
          await page.getByRole('link', { name: /^1 open shift, 2:30 PM – 8:00 PM, Tuesday/ }).click();
          const cover = page.getByRole('dialog');
          await cover.getByRole('radio', { name: /Elena Ruiz/ }).check();
          await page.screenshot({ path: `${evidence}/cover-${engine}-${width}.png` });
          const origin = page.url();
          let release!: () => void;
          const hold = new Promise<void>(done => { release = done; });
          const pause = async (route: { request(): {method(): string; headers(): Record<string,string>}; continue(): Promise<void> }) => {
            if (route.request().method() === 'POST' && route.request().headers()['next-action']) await hold;
            await route.continue();
          };
          await page.route(origin,pause);
          try {
            await cover.getByRole('button', { name: 'Assign Elena' }).press('Enter');
            const pending = cover.getByRole('button',{name:'Assigning…',exact:true});
            await pending.waitFor();
            expect(await pending.isDisabled()).toBe(true);
            expect(await cover.getByRole('radio',{name:/Elena Ruiz/}).isChecked()).toBe(true);
          } finally { release(); }
          const result = cover.getByRole('heading',{name:'Shift assigned to Elena Ruiz',exact:true});
          try { await result.waitFor({timeout:10000}); } catch (error) {
            const rows=await q("SELECT COUNT(*)::int AS n FROM shifts WHERE employee_id='WK-ELENA' AND date=$1 AND start_time='14:30' AND end_time='20:00'",[tue]);
            await page.screenshot({path:evidence+'/open-seat-before-confirmation.png'});
            throw new Error('Open-seat assignment committed rows: '+rows[0].n,{cause:error});
          }
          await page.unrouteAll({behavior:'wait'});
          expect(await result.evaluate((node:HTMLElement)=>node===document.activeElement)).toBe(true);
          await cover.getByText('They’ll see the shift when you publish the schedule.',{exact:true}).waitFor();
          await page.screenshot({ path: evidence+'/assignment-confirmed-chromium.png' });
          await cover.getByRole('button',{name:'Done',exact:true}).press('Enter');
          await cover.waitFor({state:'hidden'});
          expect(page.url()).toBe(origin);
          const assignment = grid.getByRole('link', { name: /^Elena R\..*Elena Ruiz, Tuesday, 2:30 PM – 8:00 PM, Main Office, draft$/ });
          await assignment.waitFor();
          await assignment.and(grid.locator('a:focus')).waitFor({ timeout: 5000 }).catch(async (error: Error) => {
            const focused = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 240));
            throw Error('Expected focus on the new assignment after Done. Current focus: ' + focused, { cause: error });
          });
          expect((await q("SELECT count(*)::int AS n FROM shifts WHERE employee_id='WK-ELENA' AND date=$1 AND start_time='14:30' AND end_time='20:00'", [tue]))[0].n).toBe(1);
          expect(await page.getByRole('link', { name: /^1 open shift, 2:30 PM – 8:00 PM, Tuesday/ }).count()).toBe(0);
          // By person keeps the people grid one tap away, and By shift comes back.
          await page.getByRole('link', { name: 'By person', exact: true }).click();
          await page.locator('table.cm-grid').waitFor();
          await page.getByRole('link', { name: 'By shift', exact: true }).click();
          await grid.waitFor();
          // A slow week change must not let the desktop header open an editor for the previous week.
          const nextWeek = page.locator('.cm-roster [data-week-navigation="next"]:visible');
          const destination = new URL((await nextWeek.getAttribute('href'))!, OWNED_COLLAB_ORIGIN);
          const addShift = page.locator('.c-sched > .c-title .c-sched-add-week:visible');
          const addBox = await addShift.boundingBox();
          if (!addBox) throw Error('Expected the visible desktop Add shift link');
          let releaseWeek!: () => void;
          const heldWeek = new Promise<void>(done => { releaseWeek = done; });
          const matchesWeek = (url: URL) => url.pathname === destination.pathname && url.searchParams.get('week') === destination.searchParams.get('week');
          await page.route(matchesWeek, async (route: {request(): {headers(): Record<string, string>}; continue(): Promise<void>}) => {
            if (route.request().headers().rsc) await heldWeek;
            await route.continue();
          });
          try {
            await nextWeek.press('Enter', { noWaitAfter: true });
            await page.locator('[data-week-navigation-status]').getByText('Loading week…').waitFor({ state: 'attached' });
            expect(await addShift.evaluate((node: HTMLElement) => !!node.closest('[inert]'))).toBe(true);
            await page.mouse.click(addBox.x + addBox.width / 2, addBox.y + addBox.height / 2);
            expect(new URL(page.url()).pathname).toBe('/app/schedule');
          } finally { releaseWeek(); }
          await page.waitForURL(matchesWeek);
          await nextWeek.and(page.locator('a:focus')).waitFor();
          await page.unroute(matchesWeek);
          // The next week is unplanned. Return to the seeded draft before testing the secondary Fill action.
          await page.locator('.cm-roster [data-week-navigation="previous"]:visible').press('Enter');
          await page.waitForURL((url: URL) => url.searchParams.get('week') === week);
          await assignment.waitFor();
        } else {
          const coverage = page.locator('details.swb-coverage:visible');
          const summary = coverage.locator('summary');
          await summary.getByText('Coverage this week', { exact: true }).waitFor();
          await summary.getByText('25 shifts · 37 open shifts', { exact: true }).waitFor();
          expect(await coverage.getByRole('list').count()).toBe(0);
          const tuesday = page.locator('.b-week__d:visible').filter({hasText:/^Tue/});
          await tuesday.locator('svg.b-week__gap').waitFor();
          await tuesday.click();
          const day = page.locator('.swd');
          await day.getByText('Morning · 6:00 AM – 2:30 PM', { exact: true }).waitFor();
          expect((await summary.boundingBox())!.y).toBeLessThan((await day.boundingBox())!.y);
          await summary.getByText('25 shifts · 37 open shifts', { exact: true }).waitFor();
          await summary.click();
          const main = coverage.getByRole('list', { name: 'Main Office' });
          const west = coverage.getByRole('list', { name: 'West Office' });
          expect(await main.getByRole('listitem').count()).toBe(12);
          expect(await west.getByRole('listitem').count()).toBe(13);
          const monday = west.getByRole('link', { name: /3:00 PM – 9:00 PM, Monday/ });
          expect(new URL((await monday.getAttribute('href'))!, OWNED_COLLAB_ORIGIN).searchParams.get('rosterReturn')).toContain(`day=${tue}`);
          await monday.click();
          const cover = page.getByRole('dialog');
          await cover.getByRole('heading', { name: /Monday.*3:00 PM – 9:00 PM/ }).waitFor();
          await cover.getByRole('button', { name: 'Close' }).click();
          await cover.waitFor({ state: 'hidden' });
          expect(await monday.evaluate((element: Element) => element === document.activeElement)).toBe(true);
          expect(await tuesday.getAttribute('aria-pressed')).toBe('true');
          expect(await coverage.evaluate((element: HTMLDetailsElement) => element.open)).toBe(true);
          await summary.click();
          // The desktop pass assigned Elena, so Tuesday's afternoon is full; West's evening is still open.
          await day.getByText('2 of 2', { exact: true }).first().waitFor();
          await day.getByText('0 of 1', { exact: true }).waitFor();
          await day.getByRole('link', { name: /^1 open shift, 3:00 PM – 9:00 PM/ }).click();
          await cover.getByRole('heading', { name: /3:00 PM – 9:00 PM/ }).waitFor();
          await cover.getByRole('radio',{name:/Maya Cruz/}).check();
          await page.screenshot({ path: `${evidence}/cover-${engine}-${width}.png` });
          const origin=page.url();
          await cover.getByRole('button',{name:'Assign Maya',exact:true}).click();
          await cover.getByRole('heading',{name:'Shift assigned to Maya Cruz',exact:true}).waitFor();
          await page.screenshot({path:evidence+'/assignment-confirmed-webkit.png'});
          await cover.getByRole('button',{name:'Done',exact:true}).press('Enter');
          await cover.waitFor({state:'hidden'});
          expect(page.url()).toBe(origin);
          expect(await tuesday.getAttribute('aria-pressed')).toBe('true');
          const assignment = day.getByRole('link',{name:/Maya Cruz/});
          await assignment.waitFor();
          await assignment.and(day.locator('a:focus')).waitFor({ timeout: 5000 });
          expect(await q("SELECT count(*)::int AS n FROM shifts WHERE employee_id='WK-MAYA' AND date=$1 AND start_time='15:00' AND end_time='21:00'",[tue])).toEqual([{n:1}]);
          await page.screenshot({ path: `${evidence}/week-${engine}-${width}.png`, fullPage: true });
        }
        // Fill the week opens one sheet with its choices; closing it changes nothing.
        const fillWeek = page.getByRole('button', { name: 'Fill the week', exact: true }).first();
        await fillWeek.locator('svg').waitFor();
        expect((await fillWeek.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await fillWeek.getAttribute('class')).toContain(width > 1000 ? 'b-btn--glass' : 'b-btn--ghost');
        await fillWeek.press('Enter');
        const sheet = page.getByRole('dialog');
        await sheet.getByRole('radio', { name: /Use shift times/ }).waitFor();
        expect(await sheet.getByRole('radio', { name: /Use shift times/ }).isChecked()).toBe(true);
        await sheet.getByRole('radio', { name: /Copy last week/ }).check();
        await sheet.getByRole('button', { name: 'Fill the week' }).and(page.locator(':enabled')).waitFor();
        await page.screenshot({ path: `${evidence}/fill-${engine}-${width}.png` });
        await sheet.getByRole('button', { name: 'Close' }).click();
        await sheet.waitFor({ state: 'hidden' });
        expect(await fillWeek.evaluate((element: Element) => element === document.activeElement)).toBe(true);
        expect((await q("SELECT count(*)::int AS n FROM shifts WHERE id LIKE 'wk-%'"))[0].n).toBe(4); // Fill the week closed without filling
        await page.goto(`${OWNED_COLLAB_ORIGIN}/app/schedule?week=${week}&location=loc-2`);
        const scopedCoverage = page.locator('details.swb-coverage:visible');
        await scopedCoverage.locator('summary').getByText(width > 1000 ? '13 shifts · 13 open shifts' : '12 shifts · 12 open shifts', { exact: true }).waitFor();
        await scopedCoverage.locator('summary').click();
        expect(await scopedCoverage.getByRole('list').count()).toBe(1);
        await scopedCoverage.getByRole('list', { name: 'West Office' }).waitFor();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        if (width < 700) {
          await page.setViewportSize({ width: 320, height });
          await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
          expect(await scopedCoverage.evaluate((element: Element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
          await page.setViewportSize({ width, height });

          // Filling another day's only open seat removes the opener while Tuesday is still selected.
          await page.goto(`${OWNED_COLLAB_ORIGIN}/app/schedule?week=${week}&day=${tue}`);
          const coverage = page.locator('details.swb-coverage:visible');
          const summary = coverage.locator('summary');
          await summary.press('Enter');
          const monday = coverage.getByRole('list', {name:'West Office'}).getByRole('link',{name:/3:00 PM – 9:00 PM, Monday/});
          await monday.press('Enter');
          const cover = page.getByRole('dialog');
          await cover.getByRole('radio',{name:/Maya Cruz/}).check();
          await cover.getByRole('button',{name:'Assign Maya',exact:true}).click();
          await cover.getByRole('heading',{name:'Shift assigned to Maya Cruz',exact:true}).waitFor();
          await cover.getByRole('button',{name:'Done',exact:true}).press('Enter');
          await cover.waitFor({state:'hidden'});
          await monday.waitFor({state:'detached'});
          await summary.and(coverage.locator('summary:focus')).waitFor({timeout:5000}).catch(async (error: Error) => {
            const focused = await page.evaluate(() => document.activeElement?.outerHTML.slice(0,240));
            throw Error('Expected focus to return to Coverage this week. Current focus: ' + focused, {cause:error});
          });
          expect(await page.locator('.b-week__d:visible').filter({hasText:/^Tue/}).getAttribute('aria-pressed')).toBe('true');
          expect(await q("SELECT count(*)::int AS n FROM shifts WHERE employee_id='WK-MAYA' AND date=$1 AND start_time='15:00' AND end_time='21:00'",[addDays(tue,-1)])).toEqual([{n:1}]);
        }
        await page.goto(`${OWNED_COLLAB_ORIGIN}/app/schedule?week=${weekStartFor(today)}`);
        const currentDay = page.locator(width > 1000 ? 'table.swb__grid th[aria-current="date"]' : '.b-week__d[aria-current="date"]');
        await currentDay.waitFor();
        expect(await currentDay.locator('b').textContent()).toBe(String(Number(today.slice(8))));
        if (width > 1000) await currentDay.getByText('Today', { exact: true }).waitFor();
        else expect(await currentDay.evaluate((element: Element) => getComputedStyle(element).outlineStyle)).toBe('solid');
        await page.evaluate(axeSource);
        const scope = width > 1000 ? '.swb__grid thead' : '.b-week';
        const audit = await page.evaluate(`axe.run('${scope}', {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa']}})`);
        expect(audit.violations.map((violation: { id: string }) => violation.id)).toEqual([]);
        await page.screenshot({ path: `${evidence}/calendar-header-${engine}-${width}.png` });

        await page.goto(`${OWNED_COLLAB_ORIGIN}/app/schedule/publish?week=${week}&location=loc-2`);
        const publishLocations = page.locator('#publish-locations');
        await publishLocations.getByRole('link', { name: /West Office/ }).waitFor();
        expect(await publishLocations.getByRole('link', { name: /Main Office/ }).count()).toBe(0);
        await page.getByRole('link', { name: 'Review all locations' }).click();
        await publishLocations.getByRole('link', { name: /Main Office/ }).waitFor();
        await publishLocations.getByRole('link', { name: /West Office/ }).waitFor();

        await page.goto(`${OWNED_COLLAB_ORIGIN}/app/schedule/settings?week=${week}`);
        const claims = page.locator('details').filter({ has: page.locator('#rules-open-shift-claims') });
        await claims.locator('summary').click();
        const claimSetting = claims.getByLabel('When someone claims an open shift');
        expect(await claimSetting.inputValue()).toBe('automatic');
        await claimSetting.selectOption('owner');
        await claims.getByRole('button', { name: 'Save open shift settings' }).click();
        await claims.getByText('Open shift settings saved.', { exact: true }).waitFor();
        expect(await q('SELECT owner_confirms_open_shifts FROM workspaces')).toEqual([{ owner_confirms_open_shifts: true }]);
        await page.reload();
        await claims.locator('summary').click();
        expect(await claimSetting.inputValue()).toBe('owner');
        await q('UPDATE workspaces SET owner_confirms_open_shifts=false');
        if (width < 1000) {
          await q(`UPDATE workspaces SET shift_change_policy=jsonb_set(shift_change_policy,'{coverage}',
            jsonb_build_object('revision',1,'mode',NULL,'submissionAdvanceMinutes',NULL,'completionAdvanceMinutes',NULL))`);
          await page.reload();
          await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
          const rules = page.locator('details').filter({ has: page.locator('#rules-policy') });
          await rules.locator('summary').click();
          const coveragePolicy = rules.locator('.c-rf-scope').filter({ has: page.locator('[name=scope][value=coverage]') });
          const save = coveragePolicy.getByRole('button', { name: 'Save coverage policy', exact: true }).and(coveragePolicy.locator('button:enabled'));
          const coverageBefore = await q("SELECT shift_change_policy->'coverage' AS coverage FROM workspaces");
          await save.waitFor();
          await coveragePolicy.locator('[name="completionAdvanceMinutes"]').focus();
          await page.keyboard.press('Tab');
          expect(await save.evaluate((element: HTMLElement) => element === document.activeElement)).toBe(true);
          await page.keyboard.press('Enter');
          const warning = coveragePolicy.getByRole('alert');
          await warning.waitFor();
          expect(await warning.evaluate((element: HTMLElement) => {
            const bounds = element.getBoundingClientRect();
            const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.bottom - 2);
            const text = element.querySelector('span');
            if (!text) return false;
            const range = document.createRange();
            range.selectNodeContents(text);
            const lines = [...range.getClientRects()];
            return bounds.bottom <= window.innerHeight && !!hit && element.contains(hit) &&
              lines.length > 0 && lines.every(line => line.left >= bounds.left - 1 && line.right <= bounds.right + 1);
          })).toBe(true);
          expect(await q("SELECT shift_change_policy->'coverage' AS coverage FROM workspaces")).toEqual(coverageBefore);
          const ask = coveragePolicy.locator('[name="submissionAdvanceMinutes"]');
          await coveragePolicy.locator('[name="mode"]').selectOption('MANAGER_REVIEW');
          await ask.fill('85');
          await save.press('Enter');
          const incomplete = coveragePolicy.getByText('Coverage saved. To release shifts, set the approval option and both deadlines.', {exact: true});
          await incomplete.waitFor();
          expect(await coveragePolicy.locator('.c-rf-incomplete').innerText()).toContain('Coverage saved.');
          expect(await coveragePolicy.locator('.c-rf-saved').count()).toBe(0);
          expect(await coveragePolicy.getByText('Policy saved.', {exact: true}).count()).toBe(0);
          expect(await q("SELECT shift_change_policy->'coverage' AS coverage FROM workspaces")).toEqual([
            {coverage: {revision: 2, mode: 'MANAGER_REVIEW', submissionAdvanceMinutes: 85, completionAdvanceMinutes: null}},
          ]);
          await page.reload();
          await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
          await rules.locator('summary').click();
          await coveragePolicy.getByRole('status').filter({hasText:'To release shifts, set the Coverage approval option and both deadlines.'}).waitFor();
          expect(await incomplete.count()).toBe(0);
          await coveragePolicy.locator('[name="completionAdvanceMinutes"]').fill('0');
          await save.press('Enter');
          const receipt = coveragePolicy.getByText('Policy saved.', { exact: true });
          await receipt.waitFor();
          expect(await receipt.evaluate((element: HTMLElement) => {
            const bounds = element.getBoundingClientRect();
            const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
            return bounds.bottom <= window.innerHeight && !!hit && element.parentElement?.contains(hit);
          })).toBe(true);
          await page.screenshot({path: evidence + '/coverage-policy-receipt-webkit-200.png'});

          const tradesPolicy = rules.locator('.c-rf-scope').filter({ has: page.locator('[name=scope][value=swap]') });
          const saveTrades = tradesPolicy.getByRole('button', {name:'Save trade policy',exact:true});
          const tradesDeadline = tradesPolicy.locator('[name="completionAdvanceMinutes"]');
          await tradesDeadline.fill('');
          await saveTrades.press('Enter');
          await tradesPolicy.locator('.c-rf-incomplete').filter({hasText:'Trades saved. To trade shifts, set the approval option and both deadlines.'}).waitFor();
          expect(await tradesPolicy.locator('.c-rf-saved').count()).toBe(0);
          const [partialTrade] = await q("SELECT shift_change_policy->'swap'->'completionAdvanceMinutes' AS deadline FROM workspaces");
          expect(partialTrade).toEqual({deadline:null});
          await page.reload();
          await rules.locator('summary').click();
          await tradesPolicy.getByRole('status').filter({hasText:'To trade shifts, set the Trades approval option and both deadlines.'}).waitFor();
          await tradesDeadline.fill('0');
          await saveTrades.press('Enter');
          await tradesPolicy.locator('.c-rf-saved').filter({hasText:'Policy saved.'}).waitFor();
          const [completeTrade] = await q("SELECT shift_change_policy->'swap'->'completionAdvanceMinutes' AS deadline FROM workspaces");
          expect(completeTrade).toEqual({deadline:0});
        }
        expect(errors).toEqual([]);
      } finally { await browser.close(); }
    }
  });
});

it('builds private openings from Schedule and follows an employee request through approval', async () => {
  const evidence=process.env.NEVORA_SHIFT_TIMES_EVIDENCE;
  if (!evidence) throw Error('Select an external shift times evidence directory.');
  const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer=>{
    const app=await createOwnedNextApp(evidence,{production:true,portalHttpsOrigin:OWNED_COLLAB_ORIGIN});
    defer(()=>app.close());
    await seedOwnedApp(app.database.executor);
    const scenario=await seedOwnedScenario(app.database.executor,'BUILDWEEK',0);
    const week=scenario.week;
    const q=async(text:string,values:unknown[]=[])=>await app.database.executor.query({text,values}) as Record<string,unknown>[];
    const proxy=await startOwnedTlsProxy({[OWNED_COLLAB_ORIGIN]:app.url});
    defer(()=>proxy.close());
    const desktop=await runtime.chromium.launch(),mobile=await runtime.webkit.launch();
    defer(()=>desktop.close());
    defer(()=>mobile.close());
    const options={proxy:{server:proxy.server},ignoreHTTPSErrors:true,serviceWorkers:'block' as const,reducedMotion:'reduce' as const};
    const owner=await desktop.newPage({...options,viewport:{width:1440,height:900}});
    const employee=await mobile.newPage({...options,viewport:{width:390,height:844}});
    const ownerPhone=await mobile.newPage({...options,viewport:{width:390,height:844}});
    const login=async(page:typeof owner,id:string)=>{
      await page.goto(OWNED_COLLAB_ORIGIN+'/login');
      await page.getByLabel('Employee ID',{exact:true}).fill(id);
      await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
      await page.getByRole('button',{name:'Sign in',exact:true}).click();
      await page.waitForURL((url:URL)=>url.pathname==='/app');
    };
    for (const page of [owner,employee,ownerPhone]) page.setDefaultTimeout(25000);
    await login(owner,'QAOWNER');
    await login(employee,'QA-BUILDWEEK-A');
    await login(ownerPhone,'QAOWNER');
    const schedule=OWNED_COLLAB_ORIGIN+'/app/schedule?week='+week+'&by=person';
    await owner.goto(OWNED_COLLAB_ORIGIN+'/app/schedule/new?week='+week);
    const location=owner.getByLabel('Location',{exact:true});
    await location.waitFor();
    expect(await location.inputValue()).toBe('');
    expect(await location.locator('option:checked').textContent()).toBe('Choose a location');
    await location.selectOption('loc-2');

    await owner.goto(OWNED_COLLAB_ORIGIN+'/app/schedule/build-week?week='+week+'&locationId=loc-2');
    const back=owner.getByRole('link',{name:'Back to Schedule',exact:true});
    expect(await back.getAttribute('href')).toBe('/app/schedule?week='+week+'&location=loc-2');

    await owner.goto(schedule);
    // Dec 2, 2026 (Jose; findings 11 and 38): Build week is "Set shifts needed" in the week's options menu.
    await owner.getByRole('button',{name:'More schedule actions',exact:true}).filter({visible:true}).click();
    await owner.getByRole('link',{name:'Set shifts needed',exact:true}).filter({visible:true}).click();
    const row=owner.getByRole('group',{name:'Shift 1',exact:true});
    await row.getByLabel('Days',{exact:true}).selectOption('specific');
    await row.getByLabel('Start',{exact:true}).fill('15:00');
    await row.getByLabel('End',{exact:true}).fill('16:00');
    await owner.getByText('Apply to other locations',{exact:true}).click();
    await owner.getByRole('checkbox',{name:/West Office/}).check();
    await owner.getByRole('button',{name:'Apply to selected locations'}).click();
    await owner.getByRole('button',{name:'Review week',exact:true}).click();
    await owner.getByRole('heading',{name:'Review by location',exact:true}).waitFor();
    await owner.getByText('2 openings to add',{exact:true}).waitFor();
    await owner.screenshot({path:evidence+'/build-week-owner-review.png',fullPage:true});
    await owner.getByRole('button',{name:'Save draft',exact:true}).click();
    await owner.getByRole('heading',{name:'2 draft openings saved',exact:true}).waitFor();
    expect((await q("SELECT state,remaining FROM schedule_plan_openings ORDER BY location_id")).map(row=>row.state)).toEqual(['PRIVATE','PRIVATE']);
    await owner.getByRole('link',{name:'Back to Schedule',exact:true}).last().click();
    await owner.waitForURL(schedule);
    expect(owner.url()).toBe(schedule);
    await owner.getByRole('button',{name:'More schedule actions',exact:true}).filter({visible:true}).click();
    await owner.getByRole('link',{name:'Unassigned shifts · 2',exact:true}).filter({visible:true}).waitFor();

    await employee.goto(OWNED_COLLAB_ORIGIN+'/app/schedule?week='+week);
    const extraShifts=employee.getByRole('link',{name:/^Extra shifts\b/})
      .and(employee.locator('a[href^="/app/schedule/shift-requests"]')).filter({visible:true});
    await extraShifts.click();
    await employee.waitForURL((url:URL)=>url.pathname==='/app/schedule/shift-requests');
    await employee.getByText('There are no shifts available to request right now.',{exact:true}).waitFor();

    await ownerPhone.goto(schedule);
    await ownerPhone.getByRole('button',{name:'More schedule actions',exact:true}).filter({visible:true}).click();
    await ownerPhone.getByRole('link',{name:'Unassigned shifts · 2',exact:true}).filter({visible:true}).click();
    await ownerPhone.waitForURL((url:URL)=>url.searchParams.get('view')==='openings');
    expect(await ownerPhone.getByRole('button',{name:'Review week',exact:true}).count()).toBe(0);
    const first=ownerPhone.locator('#week-openings li').filter({hasText:'Private draft'}).first();
    await first.getByRole('button',{name:'Open for requests',exact:true}).click();
    await ownerPhone.getByText('This opening is available for requests.',{exact:true}).waitFor();
    await ownerPhone.getByText('Open for requests · 1 spot left',{exact:true}).waitFor();
    await ownerPhone.screenshot({path:evidence+'/build-week-owner-mobile.png',fullPage:true});
    expect(await ownerPhone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    await employee.reload();
    await employee.getByRole('button',{name:'Request shift',exact:true}).click();
    await employee.getByText('Request sent.',{exact:true}).waitFor();
    await employee.screenshot({path:evidence+'/build-week-employee-request.png',fullPage:true});
    await ownerPhone.reload();
    await ownerPhone.getByRole('button',{name:/Approve request/}).click();
    await ownerPhone.getByRole('button',{name:'Assign anyway',exact:true}).click();
    await ownerPhone.getByText('Saved. Publish the schedule when you’re ready to share the assignment.',{exact:true}).waitFor();
    await employee.reload();
    await employee.getByText('Selected · waiting for publication',{exact:true}).waitFor();
    expect(await employee.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);

    await owner.goto(OWNED_COLLAB_ORIGIN+'/app/schedule/new?week='+week+'&locationId=loc-2');
    await owner.getByRole('switch',{name:'Leave unassigned'}).check();
    await owner.getByLabel('Start',{exact:true}).selectOption('17:00');
    await owner.getByLabel('End',{exact:true}).selectOption('18:00');
    await owner.getByRole('button',{name:'Save unassigned',exact:true}).filter({visible:true}).click();
    await owner.waitForURL((url:URL)=>url.pathname==='/app/schedule');
    expect((await q("SELECT remaining FROM schedule_plan_openings WHERE location_id='loc-2' AND state='PRIVATE'")).length).toBe(2);

    const later=addDays(week,14);
    const fullDayPlan=OWNED_COLLAB_ORIGIN+'/app/schedule/build-week?week='+later+'&locationId=loc-2';
    await owner.goto(fullDayPlan);
    await owner.waitForFunction(() => [...document.querySelectorAll('select')].filter(select =>
      select.getClientRects().length > 0 && [...select.options].some(option => option.value === 'we')).length === 1);
    const weekend=owner.getByRole('group',{name:'Shift 1',exact:true}).filter({visible:true});
    await weekend.getByLabel('Days',{exact:true}).selectOption({label:'Weekend'});
    await weekend.getByLabel('Start',{exact:true}).fill('08:00');
    await weekend.getByLabel('End',{exact:true}).fill('16:00');
    await weekend.getByText('Change one day',{exact:true}).click();
    await owner.getByRole('button',{name:'Edit this day separately · Saturday'}).click();
    const saturday=owner.getByRole('group',{name:'Shift 2',exact:true});
    await saturday.getByLabel('Start',{exact:true}).fill('00:00');
    await saturday.getByLabel('End',{exact:true}).fill('00:00');
    await saturday.getByText('All day · ends at midnight the next day',{exact:true}).waitFor();
    await owner.getByRole('button',{name:'Review week',exact:true}).click();
    await owner.getByRole('heading',{name:'Review by location',exact:true}).waitFor();
    await owner.getByRole('button',{name:'Save draft',exact:true}).click();
    await owner.getByRole('heading',{name:'2 draft openings saved',exact:true}).waitFor();
    expect(await q("SELECT date::text, start_time::text, end_time::text FROM schedule_plan_openings WHERE week_start=$1 ORDER BY date",[later])).toEqual([
      {date:addDays(later,5),start_time:'00:00:00',end_time:'24:00:00'},
      {date:addDays(later,6),start_time:'08:00:00',end_time:'16:00:00'},
    ]);
    await owner.reload();
    await owner.getByRole('link',{name:'Manage openings',exact:true}).click();
    await owner.waitForURL((url:URL)=>url.searchParams.get('view')==='openings');
    const savedDrafts=owner.locator('#week-openings').getByText('Private draft · 1 spot left',{exact:true});
    await savedDrafts.nth(1).waitFor({state:'visible'});
    expect(await savedDrafts.count()).toBe(2);

    await ownerPhone.goto(owner.url());
    await ownerPhone.getByRole('link',{name:'Edit saved draft',exact:true}).click();
    await ownerPhone.getByRole('heading',{name:'Edit saved draft',exact:true}).waitFor();
    const savedSaturday=ownerPhone.getByRole('group',{name:'Shift 1',exact:true});
    const savedSunday=ownerPhone.getByRole('group',{name:'Shift 2',exact:true});
    expect(await savedSaturday.getByLabel('Start',{exact:true}).inputValue()).toBe('00:00');
    expect(await savedSunday.getByLabel('Start',{exact:true}).inputValue()).toBe('08:00');
    await savedSunday.getByLabel('Start',{exact:true}).fill('09:00');
    await savedSunday.getByLabel('End',{exact:true}).fill('17:00');
    const spots=savedSunday.getByLabel('Unassigned spots',{exact:true});
    await spots.fill('41');
    expect(await spots.evaluate((input:HTMLInputElement)=>input.validity.rangeOverflow)).toBe(true);
    await spots.fill('40');
    expect(await spots.evaluate((input:HTMLInputElement)=>input.validity.valid)).toBe(true);
    const errorRegion=ownerPhone.locator('[role=alert][tabindex="-1"]');
    expect(await errorRegion.textContent()).toBe('');
    const url=ownerPhone.url();
    const failReview=async (route:{
      request():{method():string;headers():Record<string,string>};
      fulfill(options:{status:number;body:string}):Promise<void>;
      continue():Promise<void>;
    })=>{
      if (route.request().method()==='POST'&&route.request().headers()['next-action']) {
        await route.fulfill({status:503,body:'Fictional network failure'});
      } else await route.continue();
    };
    await ownerPhone.route(url,failReview);
    const review=ownerPhone.getByRole('button',{name:'Review week',exact:true});
    await review.focus();
    await ownerPhone.keyboard.press('Enter');
    await errorRegion.getByText('The plan couldn’t be confirmed. Try again.',{exact:true}).waitFor();
    expect(await errorRegion.evaluate((element:HTMLElement)=>element===document.activeElement&&getComputedStyle(element).outlineStyle==='solid')).toBe(true);
    await ownerPhone.unroute(url,failReview);
    await ownerPhone.getByRole('button',{name:'Review week',exact:true}).click();
    await ownerPhone.getByRole('heading',{name:'Spots to remove',exact:true}).waitFor();
    await ownerPhone.getByRole('button',{name:'Save changes',exact:true}).click();
    await ownerPhone.getByRole('heading',{name:'Draft updated',exact:true}).waitFor();
    const stale=new URL(url);
    stale.searchParams.set('week',addDays(later,7));
    await ownerPhone.goto(stale.href);
    await ownerPhone.getByText('This location has no private openings to edit. They may have been assigned or opened for requests. A new draft creates private openings for you to review.',{exact:true}).waitFor();
    await ownerPhone.getByRole('link',{name:'Start a new draft',exact:true}).click();
    await ownerPhone.waitForURL((address:URL)=>!address.searchParams.has('view')
      &&address.searchParams.get('week')===stale.searchParams.get('week')
      &&address.searchParams.get('locationId')===stale.searchParams.get('locationId'));

    expect(await q("SELECT date::text, start_time::text, end_time::text, remaining FROM schedule_plan_openings WHERE week_start=$1 AND state='PRIVATE' ORDER BY date",[later])).toEqual([
      {date:addDays(later,5),start_time:'00:00:00',end_time:'24:00:00',remaining:1},
      {date:addDays(later,6),start_time:'09:00:00',end_time:'17:00:00',remaining:40},
    ]);

    const coverageWeek=addDays(week,7);
    const saturdayDate=addDays(coverageWeek,5);
    const rows=[coverageWeek,saturdayDate].map(date=>({
      date,locationId:'loc-1',positionId:'qa-pos',startTime:'08:00',endTime:'12:00',people:1,
    }));
    const executor=app.database.executor;
    const proof=await fixtureProof(executor,'QAOWNER');
    const plan=await previewBuildWeek(proof,coverageWeek,rows,executor);
    await saveBuildWeek(proof,coverageWeek,rows,plan.version,randomUUID(),executor);
    const openings=(await readBuildWeek(proof,coverageWeek,undefined,executor)).snapshot.openings;
    for(const opening of openings)await movePlanOpening(proof,opening.id,'REQUESTS',executor);
    const openingsUrl=OWNED_COLLAB_ORIGIN+'/app/schedule/build-week?week='+coverageWeek+'&locationId=loc-1&view=openings';
    const note='Saturday needs coverage';
    await owner.goto(openingsUrl);
    expect(await owner.getByText(note,{exact:true}).count()).toBe(0);
    await employee.reload();
    const monday=employee.getByRole('listitem').filter({has:employee.locator('time[datetime="'+coverageWeek+'"]')});
    await monday.getByRole('button',{name:'Request shift',exact:true}).click();
    await employee.getByText('Request sent.',{exact:true}).waitFor();
    expect(await employee.getByText(note,{exact:true}).count()).toBe(0);

    await owner.reload();
    const flagged=owner.getByRole('listitem').filter({hasText:note});
    await flagged.getByText('QA BUILDWEEK Avery',{exact:true}).waitFor();
    expect(await flagged.locator(':scope > div').evaluate((element: HTMLElement) =>
      Number.parseFloat(getComputedStyle(element).paddingInlineStart))).toBeGreaterThanOrEqual(12);
    const find=flagged.getByRole('button',{name:'Find cover',exact:true});
    await find.scrollIntoViewIfNeeded();
    await owner.screenshot({path:evidence+'/saturday-owner-desktop.png'});
    await find.press('Enter');
    const picker=flagged.getByLabel('Employee',{exact:true});
    await picker.waitFor();
    await owner.waitForFunction(()=>document.activeElement?.tagName==='SELECT');
    expect(await picker.locator('option').nth(1).getAttribute('value')).toBe(scenario.actors[0]);
    await flagged.getByRole('button',{name:'Cancel',exact:true}).click();
    await owner.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Find cover');

    await ownerPhone.goto(openingsUrl);
    await ownerPhone.getByRole('button',{name:'Find cover',exact:true}).scrollIntoViewIfNeeded();
    await ownerPhone.screenshot({path:evidence+'/saturday-owner-mobile.png'});
    await ownerPhone.context().addCookies([{name:'nv-lang',value:'es',url:OWNED_COLLAB_ORIGIN}]);
    await ownerPhone.reload();
    const buscar=ownerPhone.getByRole('button',{name:'Buscar cobertura',exact:true});
    await buscar.waitFor();
    await buscar.click();
    const mobilePicker=ownerPhone.getByLabel('Empleado',{exact:true});
    expect(await mobilePicker.evaluate((element:HTMLSelectElement)=>Number.parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
    await ownerPhone.getByRole('button',{name:'Cancelar',exact:true}).click();
    await ownerPhone.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    expect(await ownerPhone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    await buscar.scrollIntoViewIfNeeded();
    await ownerPhone.screenshot({path:evidence+'/saturday-owner-mobile-es-200.png'});

    await find.click();
    await picker.selectOption(scenario.actors[0]);
    await flagged.getByRole('button',{name:'Save assignment',exact:true}).click();
    await flagged.getByRole('button',{name:'Assign anyway',exact:true}).click();
    await owner.getByText('Saved. Publish the schedule when you’re ready to share the assignment.',{exact:true}).waitFor();
    await owner.getByText(note,{exact:true}).waitFor({state:'hidden'});
    expect(await owner.evaluate(()=>document.activeElement?.getAttribute('role'))).toBe('status');
    expect(await q(`SELECT state,remaining FROM schedule_plan_openings WHERE week_start=$1 AND date=$2`,
      [coverageWeek,saturdayDate])).toEqual([{state:'FILLED',remaining:0}]);

  });
});
