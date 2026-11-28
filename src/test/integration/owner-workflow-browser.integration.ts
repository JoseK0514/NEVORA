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
