import { expect, it } from '@rstest/core';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { seedOwnedApp, TEST_PASSWORD } from './owned-app-fixture';
import { createOwnedNextApp } from './owned-next-app';
import { withOwnedTestResources } from './owned-test-resources';
import { fixtureProof } from './shift-change-api';
import { assignOperationalScope, readOwnerOperationalScope } from '../../lib/company-access/operational-scope.server';
import { saveWeeklyShiftPlan } from '../../lib/data/weekly-shift-plan.server';

it('builds and reopens a private two-location week in English and Spanish', async () => {
  const evidence = process.env.NEVORA_SHIFT_TIMES_EVIDENCE;
  if (!evidence) throw Error('Select external browser evidence.');
  const tools = createRequire(resolve('tools/ci-browser-runtime/package.json'));
  const runtime = tools('playwright');
  const axe = tools.resolve('axe-core/axe.min.js');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence);
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const q = (text: string, values: unknown[] = []) => app.database.executor.query({ text, values });
    await q('DELETE FROM location_coverage_windows');
    let index = 0;
    for (const [engine, width, lang] of [['chromium', 1440, 'en'], ['webkit', 390, 'es']] as const) {
      const es = lang === 'es';
      const week = ['2026-12-07', '2026-12-14'][index++];
      const browser = await runtime[engine].launch();
      const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      try {
        await page.context().route('**/*', (route: { request(): { url(): string }; continue(): Promise<void>; abort(): Promise<void> }) =>
          new URL(route.request().url()).origin === app.url ? route.continue() : route.abort());
        page.setDefaultTimeout(45000);
        const button = (name: string) => page.getByRole('button', { name, exact: true });
        const errors: string[] = [];
        page.on('pageerror', (error: Error) => { if (!/due to access control checks/.test(error.message)) errors.push(error.message); });
        await q("INSERT INTO user_language_preferences(employee_id,language) VALUES('QAOWNER',$1) ON CONFLICT(employee_id) DO UPDATE SET language=excluded.language", [lang]);
        await page.goto(app.url + '/login');
        await page.locator('input[name="employeeId"]').fill('QAOWNER');
        await page.locator('input[name="password"]').fill(TEST_PASSWORD);
        await Promise.all([page.waitForURL((url: URL) => url.pathname === '/app'), page.locator('form').locator('button[type="submit"]').click()]);
        await page.goto(`${app.url}/app/schedule?week=${week}&location=loc-1`);
        await page.getByRole('link', { name: es ? 'Añadir turnos' : 'Add shifts', exact: true }).filter({ visible: true }).click();
        await page.waitForURL((url: URL) => url.pathname === '/app/schedule/week-plan' && url.searchParams.get('locationId') === 'loc-1');
        const appView = page.locator('.wp');
        await appView.waitFor();
        await page.screenshot({ path: `${evidence}/${lang}-start.png` });
        const start = es ? 'Inicio' : 'Start';
        const end = es ? 'Fin' : 'End';
        await appView.getByLabel(end, { exact: true }).selectOption('14:00');
        await button(es ? 'Añadir horas de turno' : 'Add shift hours').click();
        await appView.getByLabel(start, { exact: true }).selectOption('14:00');
        await appView.getByLabel(end, { exact: true }).selectOption('20:00');
        await button(es ? 'Añadir horas de fin de semana' : 'Add weekend hours').click();
        await appView.getByLabel(start, { exact: true }).selectOption('09:00');
        await appView.getByLabel(end, { exact: true }).selectOption('13:00');
        await button(es ? 'Añadir horas de turno' : 'Add shift hours').click();
        await button(es ? 'Fin de semana' : 'Weekend').click();
        await appView.getByLabel(start, { exact: true }).selectOption('13:00');
        await appView.getByLabel(end, { exact: true }).selectOption('17:00');
        const copy = button(es ? 'Usar en otros locales' : 'Use at other locations');
        await copy.click();
        await appView.locator('.wp__copy input[type="checkbox"]').check();
        await button(es ? 'Copiar horas' : 'Copy hours').click();
        const place = appView.getByLabel(es ? 'Local' : 'Location', { exact: true });
        await place.selectOption('loc-2');
        await appView.locator('.wp__shift-toggle').nth(2).click();
        await appView.locator('.wp__day-override summary').filter({ hasText: es ? 'Cambiar un día' : 'Change one day' }).click();
        await button(es ? 'sábado' : 'Saturday').click();
        await appView.getByLabel(start, { exact: true }).selectOption('10:00');
        const fit = async () => expect(await appView.evaluate((element: HTMLElement) => ({
          scroll: element.scrollWidth - element.clientWidth,
          outer: document.documentElement.scrollWidth - innerWidth,
        }))).toMatchObject({ scroll: 0, outer: 0 });
        await fit();
        await page.addScriptTag({ path: axe });
        const violations = await page.evaluate(async () => {
          const engine = (window as unknown as { axe: { run: (selector: string, rules: unknown) => Promise<{ violations: { id: string }[] }> } }).axe;
          return (await engine.run('.wp', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map(result => result.id);
        });
        expect(violations).toEqual([]);
        for (const testWidth of (es ? [320, 390] : [768, 1440])) {
          await page.setViewportSize({ width: testWidth, height: 900 });
          await fit();
          await page.screenshot({ path: `${evidence}/${lang}-${testWidth}-edit.png` });
        }
        if (es) {
          await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
          await fit();
          await page.screenshot({ path: `${evidence}/${lang}-390-large-text.png` });
          await page.addStyleTag({ content: 'html { font-size: revert !important; }' });
        }
        await button(es ? 'Revisar semana' : 'Preview week').click();
        const summary = appView.locator('.wp__summary');
        await summary.first().waitFor();
        expect(await summary.allTextContents()).toEqual(Array(2).fill(es ? '14 disponibles · 0 asignados' : '14 open · 0 assigned'));
        expect(await appView.getByRole('heading', { name: es ? 'Revisar semana' : 'Preview week' }).evaluate((el: Element) => el === document.activeElement)).toBe(true);
        await page.screenshot({ path: `${evidence}/${lang}-preview.png` });
        expect(await q('SELECT revision FROM weekly_shift_plans WHERE week_start=$1', [week])).toEqual([]);
        await button(es ? 'Guardar esta semana' : 'Save this week').click();
        await appView.getByRole('heading', { name: es ? 'Esta semana quedó guardada' : 'This week is saved' }).waitFor();
        const [drafts, assigned] = await Promise.all([
          q(`SELECT location_id AS id,
            (SELECT r->>'startTime' FROM jsonb_array_elements(rows) r WHERE r->'days' @> '[6]' AND r->>'endTime'='13:00') AS saturday,
            (SELECT r->>'startTime' FROM jsonb_array_elements(rows) r WHERE r->'days' @> '[0]' AND r->>'endTime'='13:00') AS sunday
            FROM weekly_shift_plans WHERE week_start=$1 ORDER BY location_id`, [week]),
          q('SELECT id FROM schedules WHERE week_start=$1', [week]),
        ]);
        expect(drafts).toEqual([{ id: 'loc-1', saturday: '09:00', sunday: '09:00' }, { id: 'loc-2', saturday: '10:00', sunday: '09:00' }]);
        expect(assigned).toEqual([]);
        await page.reload();
        await appView.getByRole('heading', { name: es ? 'Plan de esta semana' : 'This week’s plan' }).waitFor();
        const day = appView.locator('summary').filter({ hasText: es ? 'sábado' : 'Saturday' });
        await day.click();
        await appView.getByRole('link', { name: es ? 'Asignar turno' : 'Assign shift', exact: true }).first().click();
        await page.waitForURL((url: URL) => url.pathname === '/app/schedule/new' && url.searchParams.get('start') === '09:00' && url.searchParams.get('locationId') === 'loc-1');
        await page.locator('#create-shift-form').waitFor();
        if (!es) {
          const manager = 'QA-PLAN-MANAGER';
          const staff = 'QA-PLAN-STAFF';
          const reviewWeek = '2026-12-21';
          await q(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id)
            VALUES('QA-PLAN-MANAGER','Fictional','Manager','555-0160','MANAGER','loc-1'),
            ('QA-PLAN-STAFF','Fictional','Qualified','555-0161','EMPLOYEE','loc-1');
            INSERT INTO employee_credentials(employee_id,password_hash,must_change_password)
            SELECT 'QA-PLAN-MANAGER',password_hash,false FROM employee_credentials WHERE employee_id='QAOWNER';
            INSERT INTO employee_positions(employee_id,position_id) VALUES('QA-PLAN-STAFF','qa-pos')`);
          const ex = app.database.executor;
          const owner = await fixtureProof(ex, 'QAOWNER');
          const scope = await readOwnerOperationalScope(owner, manager, ex);
          if (scope.state !== 'ready') throw new Error('Expected fictional Manager context.');
          const current = scope.data.current;
          expect((await assignOperationalScope(owner, manager, {
            action: 'ASSIGN', operationId: randomUUID(), expectedEmployeeVersion: current.employeeUpdatedAt,
            expectedScopeRevision: current.scopeRevision, expectedRoleGeneration: current.roleGeneration,
            scope: { mode: 'LOCATIONS', locationIds: ['loc-1'] },
          }, ex)).state).toBe('saved');
          expect((await saveWeeklyShiftPlan(owner, { weekStart: reviewWeek, locations: [{
            locationId: 'loc-1', expectedRevision: 0, rows: [{ days: [1], startTime: '00:00', endTime: '24:00', people: 1, positionId: 'qa-pos' }],
          }] }, ex)).status).toBe('saved');

          await page.context().clearCookies();
          await page.goto(app.url + '/login');
          await page.locator('input[name="employeeId"]').fill(manager);
          await page.locator('input[name="password"]').fill(TEST_PASSWORD);
          await Promise.all([page.waitForURL((url: URL) => url.pathname === '/app'), page.locator('form').locator('button[type="submit"]').click()]);
          await page.goto(`${app.url}/app/schedule?week=${reviewWeek}&location=loc-1`);
          await page.getByRole('link', { name: 'Add shifts', exact: true }).filter({ visible: true }).click();
          await appView.locator('summary').filter({ hasText: 'Monday' }).click();
          await appView.getByRole('link', { name: 'Assign shift' }).click();
          const form = page.locator('#create-shift-form');
          await form.getByText('Ends Tue, Dec 22', { exact: true }).waitFor();
          expect(await form.locator('select[name="positionId"]').inputValue()).toBe('qa-pos');
          await form.locator('select[name="employeeId"]').selectOption(staff);
          expect(await form.evaluate((element: HTMLFormElement) => {
            const data = new FormData(element);
            return { person: data.get('employeeId'), location: data.get('locationId'),
              position: data.get('positionId'), start: data.get('startTime'), end: data.get('endTime') };
          })).toEqual({ person: staff, location: 'loc-1', position: 'qa-pos', start: '00:00', end: '24:00' });
          await page.screenshot({ path: `${evidence}/scoped-midnight-assignment.png` });
        }
        expect(errors).toEqual([]);
      } catch (error) {
        await writeFile(`${evidence}/${lang}-browser-failure.txt`, await page.locator('body').innerText());
        await page.screenshot({ path: `${evidence}/${lang}-failure.png` });
        throw error;
      } finally { await browser.close(); }
    }
  });
});
