import { expect, it } from '@rstest/core';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedOwnedApp, seedOwnedScenario, TEST_PASSWORD } from './owned-app-fixture';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { createOwnedNextApp } from './owned-next-app';
import { withOwnedTestResources } from './owned-test-resources';
import { startOwnedTlsProxy } from './owned-tls-proxy';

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
        const dismiss = estimate.getByRole('button', { name: 'Dismiss pay rate reminder' });
        await dismiss.tap();
        await dismiss.waitFor({ state: 'hidden' });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.reload();
        await estimate.locator('.lc-sr:not([aria-busy="true"])').waitFor({ state: 'attached' });
        expect(await estimate.isVisible()).toBe(true);
        expect(await dismiss.count()).toBe(0);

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

it('time-off Keep never decides; one explicit decision saves once from detail, list, Inbox and approved requests in English and Spanish', async () => {
  const evidence = process.env.NEVORA_OWNER_INBOX_EVIDENCE;
  if (!evidence) throw Error('Select an external Owner browser evidence directory.');
  const {timeOffDecisionScenarios} = await import('../../../scripts/time-off-decision-browser-scenarios.mjs');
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
