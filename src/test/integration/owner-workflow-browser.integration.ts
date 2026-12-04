import { expect, it } from '@rstest/core';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { seedOwnedApp, seedOwnedScenario, TEST_PASSWORD } from './owned-app-fixture';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { createOwnedNextApp } from './owned-next-app';
import { withOwnedTestResources } from './owned-test-resources';
import { startOwnedTlsProxy } from './owned-tls-proxy';
import { AUTH_COPY, AUTH_LANG_COOKIE } from '../../lib/auth-copy';
import { rosterHref, withRosterReturn } from '../../lib/scheduling/roster-return';

it('keeps recipient confirmation and unsaved Owner settings tied to what was reviewed', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { payrollEnabled: true, pinDevTypeReferences: true });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor, { payToolsEnabled: true });
    await app.database.executor.query({ text: `INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
      ('R2-TWIN-A','Álex','Rivera','555-0140','EMPLOYEE','loc-1'),
      ('R2-TWIN-B','Álex','Rivera','555-0141','EMPLOYEE','loc-2')`, values: [] });
    await app.database.executor.query({ text: `INSERT INTO employee_location_eligibility VALUES
      ('R2-TWIN-A','loc-1'),('R2-TWIN-B','loc-2')`, values: [] });

    for (const [engine, width, lang] of [['chromium', 1440, 'en'], ['webkit', 390, 'es']] as const) {
      const browser = await runtime[engine].launch();
      defer(() => browser.close());
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await context.addCookies([{ name: AUTH_LANG_COOKIE, value: lang, url: app.url }]);
      const page = await context.newPage();
      page.setDefaultTimeout(18000);
      const visit = (path: string) => page.goto(app.url + path, { waitUntil: 'load' });
      await visit('/login');
      await page.getByLabel(AUTH_COPY[lang].employeeId, { exact: true }).fill('QAOWNER');
      await page.getByLabel(AUTH_COPY[lang].password, { exact: true }).fill(TEST_PASSWORD);
      await page.getByRole('button', { name: AUTH_COPY[lang].signIn, exact: true }).click();
      await page.waitForURL(app.url + '/app');

      await visit('/app/payroll/issued');
      const picker = page.locator('select[name=employeeId]');
      const firstRecipient = 'Álex Rivera · ID R2-TWIN-A · Northside Main Office';
      const secondRecipient = 'Álex Rivera · ID R2-TWIN-B · Northside West Office';
      expect(await picker.locator('option[value=R2-TWIN-A]').textContent()).toBe(firstRecipient);
      expect(await picker.locator('option[value=R2-TWIN-B]').textContent()).toBe(secondRecipient);
      const confirm = page.locator('input[name=confirmed]');
      expect(await confirm.isDisabled()).toBe(true);
      await picker.selectOption('R2-TWIN-A');
      await page.locator('#issued-confirm-recipient').getByText(firstRecipient, { exact: true }).waitFor();
      await confirm.check();
      await picker.selectOption('R2-TWIN-B');
      await page.locator('#issued-confirm-recipient').getByText(secondRecipient, { exact: true }).waitFor();
      expect(await confirm.isChecked()).toBe(false);
      if (lang === 'es') await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await confirm.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${evidence}/${engine}-issued-recipient.png` });

      const guard = page.getByRole('alertdialog', { name: lang === 'es' ? '¿Descartar los cambios?' : 'Discard changes?' });
      const keep = guard.getByRole('button', { name: lang === 'es' ? 'Seguir editando' : 'Keep editing' });
      const discard = guard.getByRole('button', { name: lang === 'es' ? 'Descartar cambios' : 'Discard changes' });
      const settings = page.locator('a[href="/app/settings"]').filter({ visible: true }).first();
      await visit('/app/settings/workspace');
      const week = page.locator('#planning-week-start');
      expect(await week.inputValue()).toBe('1');
      await week.selectOption('0');
      await page.locator('#profile-week button[type=submit]').waitFor();
      await settings.click();
      await guard.waitFor();
      await keep.click();
      expect(await week.inputValue()).toBe('0');
      await settings.click();
      await discard.click();
      await page.waitForURL(app.url + '/app/settings');
      await visit('/app/settings/workspace');
      expect(await week.inputValue()).toBe('1');

      // The external phone submit must show the same pending state as the form.
      // Abort only this owned request: failure must keep the editable draft.
      const companyName = page.locator('#workspace-name');
      const originalName = await companyName.inputValue();
      await companyName.fill('Fictional pending save');
      let releaseSave!: () => void;
      const heldSave = new Promise<void>(resolve => { releaseSave = resolve; });
      await page.route('**/app/settings/workspace', async (route: { request(): { method(): string }; abort(): Promise<void>; continue(): Promise<void> }) => {
        if (route.request().method() === 'POST') { await heldSave; await route.abort(); }
        else await route.continue();
      });
      const companySubmit = width < 768 ? page.locator('.c-setb-save:visible') : page.locator('#company-profile-form button[type=submit]:visible');
      try {
        await companySubmit.click();
        await page.locator('#company-profile-form[aria-busy="true"]').waitFor();
        expect(await companySubmit.isDisabled()).toBe(true);
        expect(await companySubmit.getAttribute('aria-busy')).toBe('true');
        expect(await companySubmit.innerText()).toBe(lang === 'es' ? 'Guardando…' : 'Saving…');
        await page.screenshot({ path: `${evidence}/${engine}-company-save-pending.png` });
      } finally { releaseSave(); }
      await page.locator('.c-setb-result[role=alert]').waitFor();
      expect(await companyName.inputValue()).toBe('Fictional pending save');
      expect(await companySubmit.isDisabled()).toBe(false);
      expect(await companySubmit.getAttribute('aria-busy')).toBeNull();
      await page.screenshot({ path: `${evidence}/${engine}-company-save-failed.png` });
      await page.unroute('**/app/settings/workspace');
      await companyName.fill(originalName);

      if (lang === 'es') {
        await page.locator('#workspace-name').fill('Empresa ficticia');
        await settings.click();
        await guard.waitFor();
        await discard.click();
        await page.waitForURL(app.url + '/app/settings');
        await visit('/app/settings/positions');
        await page.locator('button#position-add').click();
        const position = page.locator('dialog[open]').first();
        await position.locator('input[name=name]').fill('Puesto ficticio');
        await position.getByRole('button', { name: 'Cerrar', exact: true }).click();
        await guard.waitFor();
        await discard.click();
        await position.waitFor({ state: 'hidden' });

        await visit('/app/settings/locations/loc-1');
        await page.locator('#edit-location-short-name').fill('Oficina ficticia');
        await page.getByRole('button', { name: 'Guardar', exact: true }).filter({ visible: true }).first().click();
        await page.getByText('Su enlace del Clocker no cambió.', { exact: true }).waitFor();
        expect(await page.getByText('Localidad actualizada.', { exact: true }).count()).toBe(0);
      }

      await visit('/app/reports');
      const lastWeek = page.getByRole('button', { name: lang === 'es' ? 'Semana pasada' : 'Last week', exact: true });
      if (lang === 'en') await page.locator('[popovertarget="report-period-menu"]').click();
      await lastWeek.click();
      await page.waitForURL((url: URL) => url.searchParams.has('start') && url.searchParams.has('end'));
      const period = new URL(page.url()).search;
      await page.reload();
      expect(new URL(page.url()).search).toBe(period);
      if (lang === 'es') {
        await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
        await page.waitForFunction(() => document.documentElement.dataset.textStep === '200');
      }
      await page.getByRole('button', { name: lang === 'es' ? 'Exportar' : 'Export', exact: true }).filter({ visible: true }).click();
      const exportMenu = page.getByRole('group', { name: lang === 'es' ? 'Exportar este período' : 'Export this period' });
      for (const name of lang === 'es' ? ['Descargar CSV', 'Imprimir / Guardar PDF'] : ['Download CSV', 'Print / Save PDF']) {
        await exportMenu.getByRole('button', { name, exact: true }).and(exportMenu.locator('button:enabled')).waitFor();
      }
      await exportMenu.evaluate(async (menu: HTMLElement) => {
        await Promise.allSettled(menu.getAnimations().map(animation => animation.finished));
      });
      await page.screenshot({ path: `${evidence}/${engine}-insights-export.png` });
      const widthCheck = await page.evaluate(() => ({
        viewport: innerWidth,
        width: document.documentElement.scrollWidth,
        elements: Array.from(document.querySelectorAll<HTMLElement>('.c-ins *')).flatMap(element => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.right > innerWidth ? [{ element: element.getAttribute('class') || element.tagName, right: Math.round(rect.right) }] : [];
        }).slice(0, 12),
      }));
      expect(widthCheck.width, JSON.stringify(widthCheck)).toBeLessThanOrEqual(widthCheck.viewport);
      const downloaded = page.waitForEvent('download');
      await exportMenu.getByRole('button', { name: lang === 'es' ? 'Descargar CSV' : 'Download CSV', exact: true }).click();
      const download = await downloaded;
      const file = await download.path();
      expect(download.suggestedFilename()).toMatch(/\.csv$/);
      expect(await readFile(file, 'utf8')).toContain('time_off_submitted_summary');

      await visit('/app/schedule/new?locationId=loc-1&employeeId=R2-TWIN-A&start=09%3A00&end=11%3A00');
      const person = page.locator('select[name=employeeId]');
      const place = page.locator('select[name=locationId]');
      expect(await person.inputValue()).toBe('R2-TWIN-A');
      expect(await person.locator('option[value=R2-TWIN-B]').count()).toBe(0);
      await place.selectOption('loc-2');
      expect(await person.inputValue()).toBe('');
      expect(await person.locator('option[value=R2-TWIN-A]').count()).toBe(0);
      expect(await person.locator('option[value=R2-TWIN-B]').count()).toBe(1);
      expect(await page.locator('select[name=startTime]').inputValue()).toBe('09:00');
      expect(await page.locator('select[name=endTime]').inputValue()).toBe('11:00');
      await context.close();
    }
  });
});

it('hides Save staffing and hours after a confirmed save until a new edit', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const proxy = await startOwnedTlsProxy({ [OWNED_COLLAB_ORIGIN]: app.url });
    defer(() => proxy.close());

    for (const [engine, width] of [['chromium', 1440], ['webkit', 390]] as const) {
      const browser = await runtime[engine].launch();
      defer(() => browser.close());
      const page = await browser.newPage({ proxy: { server: proxy.server }, ignoreHTTPSErrors: true, serviceWorkers: 'block', viewport: { width, height: 900 } });
      page.setDefaultTimeout(25000);
      await page.goto(OWNED_COLLAB_ORIGIN + '/login');
      await page.getByLabel('Employee ID', { exact: true }).fill('QAOWNER');
      await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL((url: URL) => url.pathname === '/app');
      await page.goto(OWNED_COLLAB_ORIGIN + '/app/schedule/settings');

      const form = page.locator('form.c-rf').filter({ has: page.locator('#coverage-staffing') });
      const staffing = form.locator('details:has(#coverage-staffing) > summary');
      const minimum = form.locator('input[name="staffing-loc-1"]');
      const save = form.getByRole('button', { name: 'Save staffing and hours', exact: true });
      async function changeMinimum(key: 'ArrowUp' | 'ArrowDown', expected: string) {
        await minimum.click();
        await minimum.press(key);
        expect(await minimum.inputValue()).toBe(expected);
      }
      async function expectStaffingFocus() {
        await staffing.and(form.locator('summary:focus')).waitFor({ timeout: 5000 }).catch(async (error: Error) => {
          const focused = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200));
          throw Error(`Expected focus on the staffing heading. Current focus: ${focused}`, { cause: error });
        });
        expect(await staffing.evaluate((heading: HTMLElement) => getComputedStyle(heading).outlineStyle)).toBe('solid');
      }
      await staffing.click();
      expect(await save.isVisible(), 'opened without editing').toBe(false);
      const next = String(Number(await minimum.inputValue()) + 1);
      await changeMinimum('ArrowUp', next);
      await save.focus();
      await page.keyboard.press('Enter');
      await form.locator('.c-rf-saved').getByText('Scheduling rules saved.', { exact: true }).waitFor();
      await form.getByRole('status').filter({ hasText: 'Scheduling rules saved.' }).waitFor();
      expect(await save.isVisible(), 'confirmed save while the section is open').toBe(false);
      await expectStaffingFocus();
      await form.screenshot({ path: `${evidence}/${engine}-saved.png` });
      const [stored] = await app.database.executor.query<{ minimum_staff_per_shift: number }>({ text: "SELECT minimum_staff_per_shift FROM location_staffing_settings WHERE location_id = 'loc-1'", values: [] });
      expect(String(stored.minimum_staff_per_shift)).toBe(next);
      await expectStaffingFocus();

      await staffing.click();
      expect(await save.isVisible(), 'closed after save').toBe(false);
      await form.screenshot({ path: `${evidence}/${engine}-closed.png` });
      await staffing.click();
      expect(await minimum.inputValue()).toBe(next);
      expect(await save.isVisible(), 'reopened without editing').toBe(false);
      await changeMinimum('ArrowUp', String(Number(next) + 1));
      await save.waitFor();
      await form.screenshot({ path: `${evidence}/${engine}-edited.png` });
      await staffing.click();
      expect(await save.isVisible(), 'closed with an unsaved edit').toBe(false);
      await form.getByText('Unsaved changes', { exact: true }).waitFor();
      await staffing.click();
      expect(await minimum.inputValue()).toBe(String(Number(next) + 1));
      await save.waitFor();
      await changeMinimum('ArrowDown', next);
      expect(await save.isVisible(), 'edit reverted to the saved value').toBe(false);

      const retryValue = String(Number(next) + 1);
      await changeMinimum('ArrowUp', retryValue);
      const settingsUrl = page.url();
      let failedRequests = 0;
      await page.route(settingsUrl, async (route: {
        request(): { method(): string; headers(): Record<string, string> };
        fulfill(options: { status: number; body: string }): Promise<void>;
        continue(): Promise<void>;
      }) => {
        if (route.request().method() === 'POST' && route.request().headers()['next-action']) {
          failedRequests++;
          await route.fulfill({ status: 503, body: 'Fictional connection interruption' });
        } else await route.continue();
      });
      await form.evaluate((element: HTMLFormElement) => {
        const submit = element.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        element.requestSubmit(submit);
        element.requestSubmit(submit);
      });
      await form.getByRole('alert').filter({ hasText: "Couldn’t save your changes" }).waitFor();
      expect(failedRequests).toBe(1);
      expect(await minimum.inputValue()).toBe(retryValue);
      expect(await save.isVisible()).toBe(true);
      await page.unroute(settingsUrl);
      await save.focus();
      await page.keyboard.press('Enter');
      await form.locator('.c-rf-saved').waitFor();
      expect(await save.isVisible()).toBe(false);
      const [retried] = await app.database.executor.query<{ minimum_staff_per_shift: number }>({
        text: "SELECT minimum_staff_per_shift FROM location_staffing_settings WHERE location_id = 'loc-1'", values: [],
      });
      expect(String(retried.minimum_staff_per_shift)).toBe(retryValue);
      await form.screenshot({ path: `${evidence}/${engine}-retried.png` });
      await expectStaffingFocus();

      await changeMinimum('ArrowUp', String(Number(retryValue) + 1));
      await app.database.executor.query({
        text: "UPDATE employee_sessions SET expires_at = now() - interval '1 second' WHERE employee_id = 'QAOWNER'",
        values: [],
      });
      await save.press('Enter');
      await page.waitForURL((url: URL) => url.pathname === '/login' && url.searchParams.get('ended') === '1');
      await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
      const [afterExpiry] = await app.database.executor.query<{ minimum_staff_per_shift: number }>({
        text: "SELECT minimum_staff_per_shift FROM location_staffing_settings WHERE location_id = 'loc-1'", values: [],
      });
      expect(String(afterExpiry.minimum_staff_per_shift)).toBe(retryValue);
    }
  });
}, 300000);

it('remembers the Owner pay reminder dismissal and uses the refreshed revision for consecutive template edits', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const fixture = await seedOwnedScenario(app.database.executor, 'PAYREMINDER', 0);
    const proxy = await startOwnedTlsProxy({ [OWNED_COLLAB_ORIGIN]: app.url });
    defer(() => proxy.close());
    for (const engine of ['chromium', 'webkit']) {
      const browser = await runtime[engine].launch();
      try {
        const page = await browser.newPage({
          proxy: { server: proxy.server }, ignoreHTTPSErrors: true, serviceWorkers: 'block',
          viewport: { width: 390, height: 844 }, hasTouch: true,
        });
        page.setDefaultTimeout(25000);
        await page.goto(OWNED_COLLAB_ORIGIN + '/login');
        await page.getByLabel('Employee ID', { exact: true }).fill('QAOWNER');
        await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.waitForURL((url: URL) => url.pathname === '/app');
        await page.goto(OWNED_COLLAB_ORIGIN + '/app/schedule?week=' + fixture.week);
        const estimate = page.locator('#schedule-labor-cost');
        const scheduleUrl = page.url();
        await page.locator('.c-page.c-sched').waitFor({state:'attached'});
        expect(await estimate.count()).toBe(0);
        const setPayTools = async (enabled:boolean) => {
          await page.goto(OWNED_COLLAB_ORIGIN + '/app/settings/features');
          const toggle=page.getByRole('switch',{name:'Pay tools',exact:true});
          await toggle.waitFor({state:'visible'});
          expect(await toggle.count()).toBe(1);
          const saved=page.waitForResponse((response: { url():string; request():{method():string} }) =>
            response.url().endsWith('/api/workspace-presentation') && response.request().method()==='POST');
          await toggle.click();
          expect((await saved).status()).toBe(200);
          await page.reload();
          expect(await toggle.isChecked()).toBe(enabled);
        };
        await setPayTools(true);
        await page.goto(scheduleUrl);
        const dismiss = estimate.getByRole('button', { name: 'Dismiss pay rate reminder' });
        await dismiss.tap();
        await dismiss.waitFor({ state: 'hidden' });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.reload();
        await estimate.locator('.lc-sr:not([aria-busy="true"])').waitFor({ state: 'attached' });
        expect(await estimate.isVisible()).toBe(true);
        expect(await dismiss.count()).toBe(0);
        await estimate.getByText('View calculation', {exact: true}).click();
        await estimate.getByText('0 h at recorded hourly rates', {exact: true}).first().waitFor();
        await estimate.locator('details[open] .lc-calculation')
          .getByText('Base pay for priced hours: $0.00', {exact: true}).first().waitFor({ state: 'visible' });
        await estimate.getByRole('button', {name: 'Refresh'}).click();
        await estimate.getByRole('button', {name: 'Refresh'}).waitFor();
        expect(await dismiss.count()).toBe(0);
        await setPayTools(false);
        await page.goto(scheduleUrl);
        await page.locator('.c-page.c-sched').waitFor({state:'attached'});
        expect(await estimate.count()).toBe(0);

        // A copied batch row belongs to the same employee until the Owner assigns a different person.
        await page.goto(OWNED_COLLAB_ORIGIN + '/app/schedule/new?week=' + fixture.week + '&date=' + fixture.week);
        const field = (name: string) => page.locator('select[name="' + name + '"]:visible');
        await field('employeeId').selectOption(fixture.actors[0]);
        expect(await field('endTime').inputValue()).toBe('');
        await field('locationId').selectOption('loc-1');
        await field('startTime').selectOption('08:00');
        await field('endTime').selectOption('16:00');
        await page.getByRole('button', {name: 'Add shift on this day'}).click();
        expect(await field('shift-1-date').inputValue()).toBe(fixture.week);
        expect(await field('shift-1-locationId').inputValue()).toBe('loc-1');
        expect(await field('shift-1-employeeId').inputValue()).toBe(fixture.actors[0]);
        expect(await field('shift-1-startTime').inputValue()).toBe('');
        expect(await field('shift-1-endTime').inputValue()).toBe('');
        await page.getByRole('button', {name: 'Remove shift 2'}).click();
        await page.getByRole('button', {name: 'Repeat on next day'}).click();
        expect(await field('shift-1-endTime').inputValue()).toBe('16:00');
        await field('shift-1-employeeId').selectOption(fixture.actors[1]);
        expect(await field('shift-1-startTime').inputValue()).toBe('');
        expect(await field('shift-1-endTime').inputValue()).toBe('');
        await field('shift-1-startTime').selectOption('10:00');
        await field('shift-1-endTime').selectOption('13:15');
        await field('shift-1-employeeId').selectOption(fixture.actors[2]);
        expect(await field('shift-1-startTime').inputValue()).toBe('10:00');
        expect(await field('shift-1-endTime').inputValue()).toBe('13:15');

        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
          const name = 'Fixture week ' + engine + ' ' + width;
          await page.goto(OWNED_COLLAB_ORIGIN + '/app/schedule/templates?week=' + fixture.week);
          await page.locator('#st-template-name').fill(name);
          await page.locator('#st-save button[type="submit"]').click();
          await page.getByRole('link', { name: 'View and edit · ' + name }).click();
          await page.getByRole('button', { name: 'Rename', exact: true }).click();
          await page.locator('.tpl-editor input[name="name"]').fill(name + ' revised');
          await page.getByRole('button', { name: 'Save changes' }).click();
          await page.getByText('Template updated.', { exact: true }).waitFor();
          await page.getByRole('button', { name: /Edit shift/ }).first().click();
          await page.locator('.tpl-editor textarea[name="notes"]').fill('Fixture shift note');
          await page.getByRole('button', { name: 'Save changes' }).click();
          await page.getByText('Fixture shift note', { exact: true }).waitFor();
          await page.reload();
          await page.locator('.tpl-note').filter({hasText:'Fixture shift note'}).first().waitFor();
        }
      } finally {
        await browser.close();
      }
    }
  });
});

it('keeps the Schedule header and time-off history separated at normal and large text sizes', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const fixture = await seedOwnedScenario(app.database.executor, 'OWNERSPACING', 0);
    const proxy = await startOwnedTlsProxy({ [OWNED_COLLAB_ORIGIN]: app.url });
    defer(() => proxy.close());
    const browser = await runtime.chromium.launch();
    defer(() => browser.close());
    const page = await browser.newPage({ proxy: { server: proxy.server }, ignoreHTTPSErrors: true,
      serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20000);
    await page.goto(OWNED_COLLAB_ORIGIN + '/login');
    await page.getByLabel('Employee ID', { exact: true }).fill('QAOWNER');
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL((url: URL) => url.pathname === '/app');

    const gaps: { surface: string; width: number; textSize: number; gap: number }[] = [];
    const historyLayout: { state: string; width: number; textSize: number; left: number; right: number; height: number }[] = [];
    const weekUrl = OWNED_COLLAB_ORIGIN + '/app/schedule?week=' + fixture.week;
    await page.goto(weekUrl);
    // Dec 2, 2026 (Jose; findings 11 and 38): Build week is "Set shifts needed" in the week's options menu.
    await page.getByRole('button', { name: 'More schedule actions', exact: true }).filter({ visible: true }).first().click();
    await page.getByRole('link', { name: 'Set shifts needed', exact: true }).filter({ visible: true }).first().click();
    await page.waitForURL((url: URL) => url.pathname === '/app/schedule/build-week');
    await page.goBack();
    await page.waitForURL(weekUrl);
    const date = page.locator('.c-sched > header.c-title .c-title__sub').filter({visible:true});
    const week = page.locator('.c-sched-gridbar > .c-sched-week__nav').filter({visible:true});
    const bounds = async (locator: typeof date) => {
      await locator.waitFor();
      return (await locator.boundingBox())!;
    };
    for (const width of [1440, 950, 768]) {
      await page.setViewportSize({width, height:900});
      for (const textSize of [100, 200]) {
        await page.evaluate((size: number) => { document.documentElement.style.fontSize = size === 200 ? '200%' : ''; }, textSize);
        const subtitle = await bounds(date);
        gaps.push({surface:'Schedule after Back',width,textSize,gap:(await bounds(week)).y - subtitle.y - subtitle.height});
      }
    }

    const requests = OWNED_COLLAB_ORIGIN + '/app/requests?tab=pending';
    const list = page.locator('.q-timeoff > .q-list').filter({visible:true});
    const history = page.getByRole('link', { name: 'Withdrawn and cancelled requests', exact: true });
    const measureRequests = async (state: string) => {
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({width,height:900});
        for (const textSize of [100, 200]) {
          await page.evaluate((size: number) => { document.documentElement.style.fontSize = size === 200 ? '200%' : ''; }, textSize);
          const content = await bounds(list);
          const button = await bounds(history);
          gaps.push({surface:state,width,textSize,gap:button.y - content.y - content.height});
          historyLayout.push({state,width,textSize,left:button.x - content.x,
            right:button.x + button.width - content.x - content.width,height:button.height});
        }
      }
    };
    await page.goto(requests);
    await list.getByText('New time off requests show up here.', { exact:true }).waitFor();
    await measureRequests('Empty requests');
    await history.click();
    await page.waitForURL((url: URL) => url.searchParams.get('tab') === 'closed');
    await page.getByRole('heading', {name:'Withdrawn and cancelled requests',exact:true}).waitFor();
    await app.database.executor.query({
      text: "INSERT INTO time_off_requests(id,employee_id,start_date,end_date,status) VALUES('owner-spacing',$1,$2,$2,'PENDING')",
      values:[fixture.actors[0],fixture.sourceDate],
    });
    await page.goto(requests);
    await list.getByText('QA OWNERSPACING Avery', {exact:true}).waitFor();
    await measureRequests('Pending requests');

    expect(gaps.filter(check => check.gap < 8)).toEqual([]);
    expect(historyLayout.filter(check => Math.abs(check.left) > 1 || Math.abs(check.right) > 1 || check.height < 44)).toEqual([]);
  });
}, 300000);

it('time-off Keep never decides; one explicit decision saves once from detail, list, Inbox and approved requests in English and Spanish', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const {timeOffDecisionScenarios,timeOffRepairRecoveryScenario} = await import('../../../scripts/time-off-decision-browser-scenarios.mjs');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, {production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN});
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const fixture = await seedOwnedScenario(app.database.executor, 'LEAVEDECISION', 0);
    const query = (text: string, values: unknown[] = []) => app.database.executor.query({text,values});
    const proxy = await startOwnedTlsProxy({[OWNED_COLLAB_ORIGIN]: app.url});
    defer(() => proxy.close());
    for (const engine of ['chromium', 'webkit']) {
      const browser = await runtime[engine].launch();
      try {
        const context = await browser.newContext({proxy:{server:proxy.server},ignoreHTTPSErrors:true,serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true});
        const page = await context.newPage();page.setDefaultTimeout(25000);
        await page.goto(OWNED_COLLAB_ORIGIN+'/login');
        await page.getByLabel('Employee ID',{exact:true}).fill('QAOWNER');
        await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.waitForURL((url:URL)=>url.pathname==='/app');
        for (const lang of ['en','es']) {
          await query("INSERT INTO user_language_preferences(employee_id,language) VALUES('QAOWNER',$1) ON CONFLICT(employee_id) DO UPDATE SET language=excluded.language",[lang]);
          const records = await timeOffDecisionScenarios({page,origin:OWNED_COLLAB_ORIGIN,query,employeeId:fixture.actors[0],evidence,label:engine,lang});
          expect(records).toHaveLength(5);
        }
        if(engine==='chromium'){
          await page.setViewportSize({width:1280,height:840});
          await query("UPDATE user_language_preferences SET language='en' WHERE employee_id='QAOWNER'");
          const repaired=await timeOffRepairRecoveryScenario({page,origin:OWNED_COLLAB_ORIGIN,query,employeeId:fixture.actors[0],
            date:fixture.sourceDate,shiftId:fixture.sourceId,replacementId:fixture.actors[2],evidence,label:engine});
          await page.goto(OWNED_COLLAB_ORIGIN+'/app/schedule/publish?week='+fixture.week);
          const submit=page.locator('form.c-publish__go button[type=submit]:visible').first();
          await submit.click();
          await page.waitForURL((url:URL)=>url.pathname==='/app/schedule'||url.searchParams.get('review')==='changes');
          if(new URL(page.url()).pathname.endsWith('/publish')){
            await submit.click();
            await page.waitForURL((url:URL)=>url.pathname==='/app/schedule');
          }
          expect(await query(`SELECT sh.employee_id FROM schedule_publication_revision_shifts sh
            JOIN schedule_publication_revisions rev ON rev.id=sh.revision_id
            WHERE sh.source_shift_id=$1 ORDER BY rev.revision_number DESC LIMIT 1`,[fixture.sourceId]))
            .toEqual([{employee_id:fixture.actors[2]}]);
          await page.goto(OWNED_COLLAB_ORIGIN+repaired.repair);
          await page.locator('.ls-repair:visible').first().getByText('This shift no longer needs a replacement').waitFor();
          await page.screenshot({path:evidence+'/chromium-repair-cleared-after-publication.png'});
        }
      } finally {await browser.close();}
    }
  });
}, 900000);

it('keeps keyboard focus in the notification preview when a retry replaces the button', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, {production:true, portalHttpsOrigin:OWNED_COLLAB_ORIGIN});
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const proxy = await startOwnedTlsProxy({[OWNED_COLLAB_ORIGIN]:app.url});
    defer(() => proxy.close());
    for (const engine of ['chromium','webkit']) {
      const browser = await runtime[engine].launch();
      try {
        const page = await browser.newPage({proxy:{server:proxy.server},ignoreHTTPSErrors:true,
          viewport:{width:engine==='webkit'?390:1440,height:900},reducedMotion:'reduce'});
        let retry = false;
        await page.route('**/api/notifications', async (route:{fulfill:(options:{status:number;json:unknown})=>Promise<void>}) => {
          if (!retry) return route.fulfill({status:503,json:{state:'unavailable',reason:'read_failed'}});
          return route.fulfill({status:200,json:{state:'ready',kind:'notifications',coverage:'complete',observedAt:new Date().toISOString(),validForMs:45000,items:[]}});
        });
        await page.goto(OWNED_COLLAB_ORIGIN+'/login');
        await page.getByLabel('Employee ID',{exact:true}).fill('QAOWNER');
        await page.getByLabel('Password',{exact:true}).fill(TEST_PASSWORD);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.waitForURL(OWNED_COLLAB_ORIGIN+'/app');
        const bell=page.locator('.portal-notification-bell'), panel=page.locator('[data-notification-preview]');
        await bell.focus();
        await page.keyboard.press('Enter');
        const button=panel.getByRole('button',{name:'Try again',exact:true});
        await button.waitFor();
        retry=true;
        await button.click();
        await panel.getByText('Nothing new',{exact:true}).waitFor();
        expect(await panel.evaluate((el:HTMLElement)=>el.contains(document.activeElement))).toBe(true);
        await panel.getByRole('button',{name:'Close notifications'}).focus();
        await page.keyboard.press('Tab');
        expect(await panel.getByRole('link',{name:'See all'}).evaluate((el:HTMLElement)=>el===document.activeElement)).toBe(true);
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Escape');
        await panel.waitFor({state:'hidden'});
        expect(await bell.evaluate((el:HTMLElement)=>el===document.activeElement)).toBe(true);
      } finally {await browser.close();}
    }
  });
}, 600000);

it('keeps the shared number arrows clickable beside a right-aligned quarter-hour value', async () => {
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  for (const engine of ['chromium', 'webkit', 'firefox']) {
    const browser = await runtime[engine].launch();
    try {
      const page = await browser.newPage();
      await page.setContent('<label>Target hours <input type="number" min="0" max="168" step="0.25" value="40"></label>');
      await page.addStyleTag({path: resolve('src/app/globals.css')});
      await page.addStyleTag({content: 'input { box-sizing: border-box; width: 120px; height: 48px; padding: 0 12px; text-align: right; font: 16px sans-serif; }'});
      const field = page.getByRole('spinbutton', {name: 'Target hours'});
      const box = await field.boundingBox();
      const x = box.x + box.width - 20, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.click(x, y - 4);
      expect(await field.inputValue(), engine).toBe('40.25');
      await page.mouse.click(x, y + 4);
      expect(await field.inputValue(), engine).toBe('40');
      await field.press('ArrowDown');
      expect(await field.inputValue(), engine).toBe('39.75');
    } finally {
      await browser.close();
    }
  }
});

it('keeps the Clocker photo retention unit clear of the native number arrows', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { FieldB } = await import('@/app/app/settings/settings-b-form');
  const { clockerOwnerCopy } = await import('@/components/clocker-owner-copy');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  const styles = [
    'src/app/globals.css', 'src/app/b-tokens.css', 'src/components/corp/corp.css',
    'src/app/app/b-foundation.css', 'src/app/app/owner-b-settings.css',
    'src/app/app/settings/settings-b.css', 'src/app/app/settings/settings-b-quantity.css',
    'src/components/clocker-photo/photo-settings.css',
  ];
  for (const engine of ['chromium', 'webkit', 'firefox']) {
    const browser = await runtime[engine].launch();
    try {
      const page = await browser.newPage();
      for (const lang of ['en', 'es'] as const) {
        const words = clockerOwnerCopy[lang];
        const field = renderToStaticMarkup(createElement(FieldB, {
          label: words.photosKeep, id: 'photo-retention-days', name: 'retentionDays', unit: words.photosDays,
          type: 'number', defaultValue: 4, min: 1, max: 30, step: 1, inputMode: 'numeric', enterKeyHint: 'done',
        }));
        await page.setContent(`<!doctype html><html lang="${lang}"><body>
          <div class="app-shell" data-nv-clean data-nv-b><main class="page-frame">
          <section class="c-page c-page--narrow c-setb ck-owner ck-frame ck-photos c-photos">
          <div class="c-photos__keep c-setb-fields">${field}</div></section></main></div></body></html>`);
        for (const path of styles) await page.addStyleTag({path: resolve(path)});
        const input = page.getByRole('spinbutton', {name: words.photosKeep});
        const unit = page.getByText(words.photosDays, {exact:true});
        expect((await input.getAttribute('aria-describedby'))?.split(' ')).toContain(await unit.getAttribute('id'));
        for (const [width, scale] of [[1440, 100], [390, 100], [320, 200]]) {
          await page.setViewportSize({width, height:900});
          await page.evaluate((size:number) => {
            document.documentElement.style.fontSize = size + '%';
            document.documentElement.dataset.textStep = String(size);
            document.documentElement.style.setProperty('--nv-text-scale', String(size / 100));
          }, scale);
          await input.fill('4');
          await input.hover();
          const box = await input.boundingBox(), label = await unit.boundingBox();
          const context = `${engine} ${lang} ${width}px at ${scale}%`;
          expect(label.x - (box.x + box.width), context).toBeGreaterThanOrEqual(6);
          expect(label.x + label.width, context).toBeLessThanOrEqual(width);
          // The native glyph width varies with engine and text size. Only probe the trailing
          // edge of the input, which the geometry checks establish is clear of the suffix.
          const y = box.y + box.height / 2;
          let stepperX: number | undefined;
          for (let inset = 4; inset <= Math.min(48, box.width / 2); inset += 2) {
            const x = box.x + box.width - inset;
            await page.mouse.click(x, y - 4);
            if (await input.inputValue() === '5') {
              stepperX = x;
              break;
            }
          }
          expect(stepperX, context).toBeDefined();
          await page.mouse.click(stepperX!, y + 4);
          expect(await input.inputValue(), context).toBe('4');
          await input.press('ArrowUp');
          expect(await input.inputValue(), context).toBe('5');
        }
      }
    } finally {
      await browser.close();
    }
  }
});

it('keeps all seven dates and the selected location when inspecting shifts on desktop and phone', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const fixture = await seedOwnedScenario(app.database.executor, 'ROSTERVIEW', 0);
    await app.database.executor.query({text: `INSERT INTO schedule_acknowledgements(week_start,employee_id,publication_revision_id)
      SELECT week_start,$2,id FROM schedule_publication_revisions WHERE week_start=$1 ORDER BY revision_number DESC LIMIT 1`, values: [fixture.week, fixture.actors[0]]});
    await app.database.executor.query({text: "UPDATE shifts SET end_time='17:00' WHERE id=$1", values: [fixture.targetId]});
    const proxy = await startOwnedTlsProxy({[OWNED_COLLAB_ORIGIN]: app.url});
    defer(() => proxy.close());
    for (const [engine, width] of [['chromium', 1440], ['webkit', 390]] as const) {
      const browser = await runtime[engine].launch();
      try {
        const phone = width === 390;
        const page = await browser.newPage({proxy: {server: proxy.server}, ignoreHTTPSErrors: true, serviceWorkers: 'block', viewport: {width, height: 900}, hasTouch: phone});
        await page.goto(OWNED_COLLAB_ORIGIN + '/login');
        await page.getByLabel('Employee ID', {exact: true}).fill('QAOWNER');
        await page.getByLabel('Password', {exact: true}).fill(TEST_PASSWORD);
        await page.getByRole('button', {name: 'Sign in', exact: true}).click();
        await page.waitForURL((url: URL) => url.pathname === '/app');
        for (const location of [undefined, 'loc-2']) {
          // The default desktop view groups by shift. This case inspects the By person roster and its day grid.
          const roster = rosterHref(fixture.week, location, undefined, true);
          const selectedDay = rosterHref(fixture.week, location, fixture.targetDate, true);
          await page.goto(OWNED_COLLAB_ORIGIN + roster);
          const fullWeek = page.locator(phone ? '#schedule-week-agenda' : '.cm-grid[data-days="7"]');
          await fullWeek.waitFor({state: 'visible'});
          expect(await fullWeek.locator(phone ? '.cm-agenda__heading' : '.cm-grid__day-button').count()).toBe(7);
          const shiftLink = fullWeek.locator('a[href*="shiftId=' + fixture.targetId + '"]').first();
          await shiftLink.click();
          await page.waitForURL((url: URL) => url.pathname === '/app/schedule/edit');
          expect(new URL(page.url()).searchParams.get('rosterReturn')).toBe(roster);
          await page.getByRole('link', {name: 'Cancel', exact: true}).first().click();
          await page.waitForURL((url: URL) => url.pathname + url.search === roster);
          await fullWeek.waitFor({state: 'visible'});
          await fullWeek.locator(phone ? '.cm-agenda__heading' : '.cm-grid__day-button').nth(2).click();
          const timeline = page.locator(phone ? '#b-schedule-day' : '.cm-grid[data-days="1"]');
          await timeline.waitFor({state: 'visible'});
          await timeline.locator('a[href*="shiftId=' + fixture.targetId + '"]').first().click();
          await page.waitForURL((url: URL) => url.pathname === '/app/schedule/edit');
          expect(new URL(page.url()).searchParams.get('rosterReturn')).toBe(selectedDay);
          await page.getByRole('link', {name: 'Cancel', exact: true}).first().click();
          await timeline.waitFor({state: 'visible'});
          await page.getByRole('link', {name: 'Full week', exact: true}).first().click();
          await fullWeek.waitFor({state: 'visible'});
          expect(new URL(page.url()).searchParams.get('location')).toBe(location ?? null);
          await page.waitForURL((url: URL) => url.pathname + url.search === roster);
          const menuId = phone ? 'b-schedule-more-actions' : 'schedule-more-actions';
          const menuTrigger = page.locator('button[popovertarget="' + menuId + '"]');
          const settingsHref = withRosterReturn('/app/schedule/settings?week=' + fixture.week, roster);
          const settings = page.locator('#' + menuId + ' a[href="' + settingsHref + '"]');
          // The URL and agenda can update before the replacement menu receives the week context.
          await settings.waitFor({state: 'attached'});
          await menuTrigger.click();
          await page.keyboard.press('Escape');
          await page.waitForFunction((id: string) => document.activeElement?.getAttribute('popovertarget') === id, menuId);
          await menuTrigger.press('Enter');
          await settings.click();
          await page.getByRole('link', {name: /Schedule activity/}).click();
          const confirmations = page.locator('#schedule-confirmations');
          await confirmations.waitFor({state: 'visible'});
          expect(await confirmations.innerText()).toContain(location ? '0 of 1 confirmed' : '1 of 2 confirmed');
          expect(await confirmations.getByText('QA ROSTERVIEW Avery').count()).toBe(location ? 0 : 1);
          await confirmations.getByRole('link', {name: /QA ROSTERVIEW Blair/}).click();
          await page.waitForURL((url: URL) => url.pathname === '/app/schedule/edit');
          expect(new URL(page.url()).searchParams.get('rosterReturn')).toBe(roster);
          await page.getByRole('link', {name: 'Cancel', exact: true}).first().click();
          await fullWeek.waitFor({state: 'visible'});
          await page.getByRole('link', {name: /Publish changes/}).first().click();
          const changes = page.locator('#publish-changes');
          await changes.getByRole('link', {name: /QA ROSTERVIEW Blair/}).click();
          await page.waitForURL((url: URL) => url.pathname === '/app/schedule/edit');
          expect(new URL(page.url()).searchParams.get('rosterReturn')).toBe(roster);
          await page.getByRole('link', {name: 'Cancel', exact: true}).first().click();
          await fullWeek.waitFor({state: 'visible'});
          if (phone) {
            const firstDay = fullWeek.locator('.cm-agenda__heading').first();
            await firstDay.evaluate((heading: HTMLElement) => heading.scrollIntoView({block: 'center', behavior: 'instant'}));
            await page.waitForFunction(() => {
              const heading = document.querySelector<HTMLElement>('#schedule-week-agenda .cm-agenda__heading');
              if (!heading) return false;
              const box = heading.getBoundingClientRect();
              const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
              if (!hit || !heading.contains(hit)) return false;
              for (let element: HTMLElement | null = heading; element; element = element.parentElement) {
                if (Number(getComputedStyle(element).opacity) < 0.99) return false;
              }
              return true;
            });
          }
          await page.screenshot({animations: 'disabled', path: resolve(evidence, engine + '-full-week-' + (location ?? 'all') + '.png')});
        }
      } finally { await browser.close(); }
    }
  });
});

it('keeps the 40-spot opening limit understandable and lets Owners reduce a legacy oversized draft', async () => {
  const evidence=process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const runtime=createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer=>{
    const app=await createOwnedNextApp(evidence,{production:true,portalHttpsOrigin:OWNED_COLLAB_ORIGIN});
    defer(()=>app.close());
    await seedOwnedApp(app.database.executor);
    const q=(text:string,values:unknown[]=[])=>app.database.executor.query({text,values});
    const proxy=await startOwnedTlsProxy({[OWNED_COLLAB_ORIGIN]:app.url});
    defer(()=>proxy.close());
    for(const [engine,width,lang,week] of [['chromium',1440,'en','2037-03-02'],['webkit',390,'es','2037-03-09']] as const) {
      await q(`INSERT INTO user_language_preferences(employee_id,language) VALUES('QAOWNER',$1)
        ON CONFLICT(employee_id) DO UPDATE SET language=EXCLUDED.language`,[lang]);
      const browser=await runtime[engine].launch();
      try {
        const context=await browser.newContext({proxy:{server:proxy.server},ignoreHTTPSErrors:true,
          serviceWorkers:'block',viewport:{width,height:900},reducedMotion:'reduce',hasTouch:width===390});
        await context.addCookies([{name:AUTH_LANG_COOKIE,value:lang,url:OWNED_COLLAB_ORIGIN}]);
        const page=await context.newPage();
        page.setDefaultTimeout(25000);
        const visit=(path:string)=>page.goto(OWNED_COLLAB_ORIGIN+path,{waitUntil:'load'});
        await visit('/login');
        await page.getByLabel(AUTH_COPY[lang].employeeId,{exact:true}).fill('QAOWNER');
        await page.getByLabel(AUTH_COPY[lang].password,{exact:true}).fill(TEST_PASSWORD);
        await page.getByRole('button',{name:AUTH_COPY[lang].signIn,exact:true}).click();
        await page.waitForURL((url:URL)=>url.pathname==='/app');
        const plan='/app/schedule/build-week?week='+week+'&locationId=loc-1';
        await visit(plan);
        const row=page.getByRole('group',{name:lang==='es'?'Turno 1':'Shift 1',exact:true});
        await row.getByLabel(lang==='es'?'Días':'Days',{exact:true}).selectOption('specific');
        await row.getByLabel(lang==='es'?'Inicio':'Start',{exact:true}).fill('08:00');
        await row.getByLabel(lang==='es'?'Fin':'End',{exact:true}).fill('12:00');
        await row.getByLabel(lang==='es'?'Personas necesarias':'People needed',{exact:true}).fill('40');
        const review=page.getByRole('button',{name:lang==='es'?'Revisar semana':'Review week',exact:true});
        await review.click();
        await page.getByRole('heading',{name:lang==='es'?'Revisar por localidad':'Review by location',exact:true}).waitFor();
        await page.getByRole('button',{name:lang==='es'?'Guardar borrador':'Save draft',exact:true}).click();
        await page.getByRole('heading',{name:lang==='es'?'40 turnos guardados en borrador':'40 draft openings saved',exact:true}).waitFor();
        const count=()=>q(`SELECT sum(remaining)::integer AS total FROM schedule_plan_openings
          WHERE week_start=$1 AND location_id='loc-1' AND state='PRIVATE'`,[week]);
        expect(await count()).toEqual([{total:40}]);
        const receipts=await q('SELECT count(*)::integer AS total FROM schedule_plan_receipts');
        await visit('/app/schedule/new?week='+week+'&locationId=loc-1');
        await page.getByRole('switch',{name:lang==='es'?'Dejar sin asignar':'Leave unassigned'}).check();
        await page.locator('select[name=date]').selectOption(week);
        await page.locator('select[name=startTime]').selectOption('08:00');
        await page.locator('select[name=endTime]').selectOption('12:00');
        const saveOne=page.getByRole('button',{name:lang==='es'?'Guardar sin asignar':'Save unassigned',exact:true}).filter({visible:true});
        const message=lang==='es'
          ?'Ya hay 40 espacios disponibles para esa localidad, fecha, puesto y horario. Reduce los espacios existentes antes de añadir otro.'
          :'There are already 40 open spots for this location, date, position and time. Reduce the existing spots before adding another.';
        for(const attempt of [1,2]) {
          const response=page.waitForResponse((reply:{url():string;request():{method():string}})=>
            reply.request().method()==='POST' && reply.url().includes('/app/schedule/new'));
          await saveOne.click();
          await response;
          // The user-visible validation and unchanged rows determine completion.
          // A streamed Next.js response may finish after the warning is usable.
          await page.getByText(message,{exact:true}).waitFor();
          expect(await count(),`attempt ${attempt}`).toEqual([{total:40}]);
          expect(await q('SELECT count(*)::integer AS total FROM schedule_plan_receipts')).toEqual(receipts);
        }
        expect(await page.locator('select[name=startTime]').inputValue()).toBe('08:00');
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        await page.getByText(message,{exact:true}).scrollIntoViewIfNeeded();
        await page.screenshot({path:`${evidence}/${engine}-opening-limit-${lang}.png`,fullPage:true});
        // Reproduce historical persisted intent, independently of the fixed writer.
        await q(`INSERT INTO schedule_plan_openings(workspace_id,id,location_id,week_start,date,position_id,start_time,end_time,starts_at,time_zone,capacity,remaining,created_by)
          SELECT workspace_id,gen_random_uuid(),location_id,week_start,date,position_id,start_time,end_time,starts_at,time_zone,1,1,created_by
          FROM schedule_plan_openings WHERE week_start=$1 AND location_id='loc-1' LIMIT 1`,[week]);
        await visit(plan+'&view=edit');
        const spots=page.getByRole('spinbutton',{name:lang==='es'?'Espacios sin asignar':'Unassigned spots',exact:true});
        await spots.waitFor();
        expect(await spots.count()).toBe(1);
        expect(await spots.inputValue()).toBe('41');
        expect(await spots.getAttribute('max')).toBe('40');
        await page.screenshot({path:`${evidence}/${engine}-legacy-41-visible-${lang}.png`,fullPage:true});
        await spots.fill('40');
        await review.click();
        await page.getByRole('heading',{name:lang==='es'?'Revisar por localidad':'Review by location',exact:true}).waitFor();
        await page.getByRole('button',{name:lang==='es'?'Guardar cambios':'Save changes',exact:true}).click();
        await page.getByRole('heading',{name:lang==='es'?'Borrador actualizado':'Draft updated',exact:true}).waitFor();
        expect(await count()).toEqual([{total:40}]);
        await page.screenshot({path:`${evidence}/${engine}-legacy-reduced-40-${lang}.png`,fullPage:true});
      } finally {await browser.close();}
    }
  });
},600000);
