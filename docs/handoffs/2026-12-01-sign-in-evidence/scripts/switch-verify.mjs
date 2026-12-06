// Language switch check: same script for before and after. Fictional data, owned local app. Collects only.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const root = process.cwd();
const { createOwnedNextApp } = await import(join(root, 'src/test/integration/owned-next-app.ts'));
const { seedOwnedApp } = await import(join(root, 'src/test/integration/owned-app-fixture.ts'));
const playwright = createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE)('playwright');
const out = process.env.VERIFY_OUT; await mkdir(out, { recursive: true });
const axeSource = await readFile('/home/user/NEVORA/node_modules/axe-core/axe.min.js', 'utf8');
const R = []; let app;
const FADE = 'main.q-auth .q-auth__col > :not(:has(.q-auth__lang, .ap-lang)), main.q-auth .q-auth__brand > :not(.q-auth__brandmark), main.q-auth .q-auth__foot';
try {
  app = await createOwnedNextApp(out, { clockerPinKey: randomBytes(32).toString('hex'), clockerPunchEnabled: true });
  await seedOwnedApp(app.database.executor);
  const browser = await playwright.chromium.launch();
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const path of ['/login', '/forgot-access', '/activate', '/no-such-page']) for (const mode of ['normal', 'reduced', 'offline']) {
    if (mode !== 'normal' && path !== '/login') continue;
    const c = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference' });
    const p = await c.newPage(); const row = { w, path, mode }; const errors = []; p.on('pageerror', e => errors.push(e.message));
    try {
      const resp = await p.goto(app.url + path, { waitUntil: 'networkidle' }); row.status = resp.status();
      await p.waitForFunction(() => { const b = document.querySelector('.q-auth__lang, .ap-lang button'); return b && !b.disabled; }, null, { timeout: 15000 });
      const id = p.locator('input[name=employeeId]');
      if (mode === 'normal' && path === '/login') { await p.getByRole('button', { name: 'Sign in', exact: true }).click(); await p.waitForTimeout(300); row.errorBefore = await p.evaluate(() => document.getElementById('login-employee-id-invalid')?.textContent || [...document.querySelectorAll('[id$=-invalid]')].map(e => e.textContent).join('|')); }
      else if (await id.count()) await id.first().fill('QAOWNER');
      await p.evaluate(() => { window.__noReload = 1; });
      const before = await p.evaluate(() => ({ html: document.documentElement.lang, h1: document.querySelector('h1')?.textContent.trim() }));
      const btn = p.locator('.q-auth__lang').first(); await btn.focus();
      if (mode === 'offline') await c.setOffline(true);
      const t0 = Date.now(); await p.keyboard.press('Enter');
      const samples = [];
      for (const ms of [60, 120, 200]) { await p.waitForTimeout(ms - (samples.length ? [60, 120, 200][samples.length - 1] : 0)); samples.push(await p.evaluate(sel => { const e = document.querySelector(sel); return e ? Number(getComputedStyle(e).opacity).toFixed(2) : 'n/a'; }, FADE)); }
      row.opacitySamples = samples;
      if (mode === 'offline') { await p.waitForTimeout(3000); await c.setOffline(false); }
      else await p.waitForFunction(prev => document.documentElement.lang !== prev, before.html, { timeout: 20000 }).catch(() => {});
      row.switchMs = Date.now() - t0;
      await p.waitForTimeout(900);
      Object.assign(row, await p.evaluate(sel => ({ reloaded: window.__noReload !== 1, html: document.documentElement.lang, main: document.querySelector('main')?.getAttribute('lang'),
        h1: document.querySelector('h1')?.textContent.trim(), idKept: document.querySelector('input[name=employeeId]')?.value ?? null,
        focus: (document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName || '').slice(0, 40),
        announced: document.querySelector('.q-auth__lang ~ [role=status], [role=status][aria-live=polite]')?.textContent ?? null, errorAfter: document.getElementById('login-employee-id-invalid')?.textContent || [...document.querySelectorAll('[id$=-invalid]')].map(e => e.textContent).join('|'), lostPage: !document.querySelector('main'),
        stuckHidden: [...document.querySelectorAll(sel)].filter(e => Number(getComputedStyle(e).opacity) < 1).length, scrollY }), FADE));
      row.before = before;
      await p.addScriptTag({ content: axeSource }); row.axe = await p.evaluate(async () => (await window.axe.run()).violations.map(v => v.id));
      await p.screenshot({ path: join(out, `switch-${w}-${path.replace(/\W+/g, '') || 'root'}-${mode}.png`), animations: 'disabled' });
      if (mode === 'normal' && path === '/login') { // and back
        await p.evaluate(() => { window.__noReload = 1; });
        const prev = await p.evaluate(() => document.documentElement.lang);
        await p.locator('.q-auth__lang').first().focus(); await p.keyboard.press('Enter');
        await p.waitForFunction(pv => document.documentElement.lang !== pv, prev, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(900);
        row.back = await p.evaluate(() => ({ reloaded: window.__noReload !== 1, html: document.documentElement.lang, h1: document.querySelector('h1')?.textContent.trim(), idKept: document.querySelector('input[name=employeeId]')?.value ?? null }));
      }
    } catch (error) { row.error = error.message.split('\n')[0]; }
    row.pageErrors = errors; R.push(row); console.log(JSON.stringify(row)); await c.close();
  }
  await browser.close();
} finally { await writeFile(join(out, 'switch.json'), JSON.stringify(R, null, 1)); console.log('SWITCH DONE'); if (app) await app.close(); }
