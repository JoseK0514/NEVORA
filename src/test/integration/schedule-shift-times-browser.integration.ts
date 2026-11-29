import { expect, it } from '@rstest/core';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { seedOwnedApp, TEST_PASSWORD } from './owned-app-fixture';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { createOwnedNextApp } from './owned-next-app';
import { withOwnedTestResources } from './owned-test-resources';
import { startOwnedTlsProxy } from './owned-tls-proxy';

/** Shift times (Jose, Nov 29, 2026): an Owner adds a shift time for every day in one save, edits its days, copies it to
 * the other location and removes it, on a phone in WebKit and on a desktop in Chromium. Fictional data only. */
it('adds, edits, copies and removes shift times in one sheet on phone and desktop', async () => {
  const evidence = process.env.NEVORA_SHIFT_TIMES_EVIDENCE;
  if (!evidence) throw Error('Select an external shift times evidence directory.');
  const runtime = createRequire(resolve('tools/ci-browser-runtime/package.json'))('playwright');
  await withOwnedTestResources(async defer => {
    const app = await createOwnedNextApp(evidence, { production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN });
    defer(() => app.close());
    await seedOwnedApp(app.database.executor);
    const q = async (text: string, values: unknown[] = []) => (await app.database.executor.query({ text, values })) as Record<string, unknown>[];
    const proxy = await startOwnedTlsProxy({ [OWNED_COLLAB_ORIGIN]: app.url });
    defer(() => proxy.close());
    for (const [engine, width, height] of [['webkit', 390, 844], ['chromium', 1440, 900]] as const) {
      await q('DELETE FROM location_coverage_windows');
      const browser = await runtime[engine].launch();
      try {
        const page = await browser.newPage({ proxy: { server: proxy.server }, ignoreHTTPSErrors: true, serviceWorkers: 'block', viewport: { width, height }, reducedMotion: 'reduce' });
        page.setDefaultTimeout(25000);
        const errors: string[] = []; // WebKit reports background requests it cancels on navigation as "due to access control checks"; those are not page faults.
        page.on('pageerror', (error: Error) => { if (!/due to access control checks/.test(error.message)) errors.push(error.message); });
        await page.goto(OWNED_COLLAB_ORIGIN + '/login');
        await page.getByLabel('Employee ID', { exact: true }).fill('QAOWNER');
        await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.waitForURL((url: URL) => url.pathname === '/app');
        await page.goto(OWNED_COLLAB_ORIGIN + '/app/schedule/shift-times');
        const main = page.locator('#st-loc-1'), west = page.locator('#st-loc-2');
        await main.getByText('No shift times yet', { exact: false }).waitFor();

        // Add 6:00 AM – 2:30 PM, two people, every day: one save writes seven days.
        await main.getByRole('button', { name: 'Add shift time' }).click();
        const sheet = page.getByRole('dialog');
        await sheet.getByLabel('Starts').selectOption('06:00');
        await sheet.getByLabel('Ends').selectOption('14:30');
        await sheet.getByRole('button', { name: 'More people' }).click();
        await page.screenshot({ path: `${evidence}/${engine}-${width}-add-sheet.png` });
        await sheet.getByRole('button', { name: 'Save', exact: true }).click();
        await main.getByText('Morning · 6:00 AM – 2:30 PM', { exact: true }).waitFor();
        await main.getByText('2 people · Mon–Sun', { exact: true }).waitFor();
        expect((await q("SELECT count(*)::int AS n FROM location_coverage_windows WHERE location_id='loc-1' AND start_time='06:00' AND end_time='14:30' AND minimum_staff=2"))[0].n).toBe(7);

        // Edit: drop Sunday. Escape first proves the sheet closes without saving and returns focus to the row.
        const row = main.getByRole('button', { name: 'Edit 6:00 AM – 2:30 PM' });
        await row.click();
        await page.keyboard.press('Escape');
        await sheet.waitFor({ state: 'hidden' });
        expect(await row.evaluate((element: Element) => element === document.activeElement)).toBe(true);
        await row.click();
        await sheet.getByRole('button', { name: 'Sunday' }).click();
        await sheet.getByRole('button', { name: 'Save', exact: true }).click();
        await main.getByText('2 people · Mon–Sat', { exact: true }).waitFor();
        expect((await q("SELECT count(*)::int AS n FROM location_coverage_windows WHERE location_id='loc-1'"))[0].n).toBe(6);

        // The other location copies the first one's shift times.
        await west.getByRole('button', { name: 'Same as Northside Main Office' }).click();
        await west.getByText('Morning · 6:00 AM – 2:30 PM', { exact: true }).waitFor();
        expect((await q("SELECT count(*)::int AS n FROM location_coverage_windows WHERE location_id='loc-2' AND minimum_staff=2"))[0].n).toBe(6);
        await page.screenshot({ path: `${evidence}/${engine}-${width}-list.png`, fullPage: true });

        // Remove it from the first location only.
        await row.click();
        await sheet.getByRole('button', { name: 'Remove', exact: true }).click();
        await main.getByText('No shift times yet', { exact: false }).waitFor();
        expect((await q("SELECT location_id, count(*)::int AS n FROM location_coverage_windows GROUP BY location_id ORDER BY 1")).map(r => `${r.location_id}:${r.n}`)).toEqual(['loc-2:6']);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      } finally { await browser.close(); }
    }
  });
});
