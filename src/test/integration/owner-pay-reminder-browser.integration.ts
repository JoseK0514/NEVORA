import { expect, it } from '@rstest/core';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedOwnedApp, seedOwnedScenario, TEST_PASSWORD } from './owned-app-fixture';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { createOwnedNextApp } from './owned-next-app';
import { withOwnedTestResources } from './owned-test-resources';
import { startOwnedTlsProxy } from './owned-tls-proxy';

it('lets the Owner dismiss the missing pay rate reminder on the phone and keeps it dismissed on desktop', async () => {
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
      } finally {
        await browser.close();
      }
    }
  });
});
