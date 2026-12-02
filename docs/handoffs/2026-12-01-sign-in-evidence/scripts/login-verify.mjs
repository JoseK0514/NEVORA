// Sign-in standards check: same script for before and after. Fictional data, owned local app. Collects only.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const root = process.cwd();
const { createOwnedNextApp } = await import(join(root, 'src/test/integration/owned-next-app.ts'));
const { seedOwnedApp, TEST_PASSWORD } = await import(join(root, 'src/test/integration/owned-app-fixture.ts'));
const playwright = createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE)('playwright');
const out = process.env.VERIFY_OUT; await mkdir(out, { recursive: true });
const axeSource = await readFile('/home/user/NEVORA/node_modules/axe-core/axe.min.js', 'utf8');
const R = { layout: [], interactions: {}, logic: {} }; let app;
const shot = (p, n, full = false) => p.screenshot({ path: join(out, n + '.png'), fullPage: full, animations: 'disabled' });
const settle = async p => { await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })))); await p.waitForTimeout(500); };
const formMetrics = p => p.evaluate(() => {
  const pick = (el, keys) => { if (!el) return null; const s = getComputedStyle(el), r = el.getBoundingClientRect(); const o = { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; for (const k of keys) o[k] = s[k]; return o; };
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Sign in');
  return { button: pick(btn, ['fontSize', 'fontWeight', 'borderRadius', 'backgroundColor', 'color', 'boxShadow']),
    id: pick(document.querySelector('input[name=employeeId]'), ['fontSize', 'borderRadius', 'borderColor']),
    pw: pick(document.querySelector('input[type=password]'), ['fontSize', 'borderRadius']),
    h1: pick(document.querySelector('h1'), ['fontSize', 'fontWeight', 'letterSpacing', 'fontFamily']),
    label: pick(document.querySelector('label'), ['fontSize', 'fontWeight']),
    card: pick(document.querySelector('.q-auth__col'), ['borderRadius', 'boxShadow', 'paddingTop']) };
});
try {
  app = await createOwnedNextApp(out, { clockerPinKey: randomBytes(32).toString('hex'), clockerPunchEnabled: true });
  await seedOwnedApp(app.database.executor);
  const browser = await playwright.chromium.launch();
  const ctxOf = (w, h, extra = {}) => browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', ...extra });
  // Layout at every width
  for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1024, 640], [1024, 768], [1280, 600], [1280, 720], [1440, 900], [1600, 900], [1920, 1080], [2560, 1440]]) for (const big of (w === 390 || w === 1440 || h <= 640) ? [false, true] : [false]) {
    const c = await ctxOf(w, h, { deviceScaleFactor: 2 }), p = await c.newPage(); const art = [];
    p.on('response', async r => { if (/mobile-access-welcome|_next\/image/.test(r.url())) art.push({ url: r.url().replace(app.url, '').slice(0, 120), bytes: Number(r.headers()['content-length'] || (await r.body().catch(() => Buffer.alloc(0))).length) }); });
    await p.goto(app.url + '/login', { waitUntil: 'networkidle' }); if (big) await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); await settle(p);
    const name = `layout-${w}x${h}${big ? '-text200' : ''}`; await shot(p, name);
    await p.addScriptTag({ content: axeSource });
    const axe = await p.evaluate(async () => (await window.axe.run()).violations.map(v => `${v.id}(${v.impact})x${v.nodes.length}`));
    const m = await p.evaluate(() => {
      const b = document.querySelector('.q-auth__brand'), vis = b && getComputedStyle(b).display !== 'none';
      const L = s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().left * 10) / 10 : null; };
      const img = document.querySelector('.q-auth__brandart img');
      const ir = img?.getBoundingClientRect();
      const texts = [...document.querySelectorAll('main *, footer *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); });
      return { overflowX: document.documentElement.scrollWidth > innerWidth + 1, panelVisible: vis, panelScroll: vis ? b.scrollHeight > b.clientHeight + 1 : null,
        edges: vis ? { mark: L('.q-auth__brandmark'), line: L('.q-auth__line'), art: L('.q-auth__brandart img'), proof: L('.q-auth__proof') } : null,
        art: img ? { shown: vis, w: Math.round(ir.width), h: Math.round(ir.height), currentSrc: img.currentSrc.replace(location.origin, '').slice(0, 90) } : null,
        overlap: vis ? (() => { const els = ['.q-auth__brandmark', '.q-auth__line', '.q-auth__support', '.q-auth__brandart img', '.q-auth__proof'].map(q => document.querySelector(q)).filter(e => e && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect()).filter(r => r.height > 0); return els.some((r, i) => i && r.top < els[i - 1].bottom - 0.5); })() : null,
        support: !!document.querySelector('.q-auth__support') && getComputedStyle(document.querySelector('.q-auth__support')).display !== 'none' && vis,
        minFont: Math.min(...texts.map(e => parseFloat(getComputedStyle(e).fontSize))), formFold: document.querySelector('button[type=submit], .q-auth__col button')?.getBoundingClientRect().bottom <= innerHeight };
    });
    R.layout.push({ name, axe, ...m, artRequests: art, form: big ? undefined : await formMetrics(p) }); await c.close();
  }
  // Interactions at 1440 and 390
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const c = await ctxOf(w, h), p = await c.newPage(); const I = {};
    await p.goto(app.url + '/login', { waitUntil: 'networkidle' }); await settle(p);
    const order = []; await p.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); order.push(await p.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return `${e.tagName.toLowerCase()}:${(e.getAttribute('aria-label') || e.textContent || e.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 30)} ring=${s.outlineStyle !== 'none' && s.outlineWidth !== '0px' ? s.outlineWidth + ' ' + s.outlineColor : s.boxShadow !== 'none' ? 'shadow' : 'NONE'}`; })); }
    I.tabOrder = order;
    const btn = p.getByRole('button', { name: 'Sign in', exact: true });
    const bg = () => btn.evaluate(e => getComputedStyle(e).backgroundColor + ' / ' + getComputedStyle(e).transform);
    await p.mouse.move(0, 0); await p.waitForTimeout(300); I.buttonRest = await bg();
    await btn.hover(); await p.waitForTimeout(400); I.buttonHover = await bg();
    const box = await btn.boundingBox(); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await p.waitForTimeout(250); I.buttonPress = await bg(); await p.mouse.up(); await p.mouse.move(0, 0);
    await p.waitForTimeout(800);
    const pw = p.locator('input[name=password]');
    const eye = p.getByRole('button', { name: 'Show password', exact: true });
    I.eyeBefore = `${await pw.getAttribute('type')} / ${await eye.getAttribute('aria-label')} / pressed=${await eye.getAttribute('aria-pressed')}`;
    await eye.click(); const eye2 = p.locator('input[name=password] ~ button, input[name=password] + * button').first(); I.eyeAfter = `${await pw.getAttribute('type')} / ${await eye2.getAttribute('aria-label').catch(() => '?')} / pressed=${await eye2.getAttribute('aria-pressed').catch(() => '?')}`; await eye2.click().catch(async () => p.getByRole('button', { name: /Hide password/ }).click()); I.eyeBack = await pw.getAttribute('type');
    // pending state: hold the POST
    await p.getByLabel('Employee ID', { exact: true }).fill('QAOWNER'); await pw.fill('wrong-password');
    let release; const held = new Promise(r => { release = r; });
    let heldOnce = false;
    await p.route('**/login**', async route => { if (!heldOnce && route.request().method() === 'POST') { heldOnce = true; await held; } await route.continue().catch(() => {}); });
    await btn.click(); await p.waitForTimeout(400);
    I.pending = await p.evaluate(() => { const b = [...document.querySelectorAll('.q-auth__col button')].find(x => /sign|signing|entrando|iniciando/i.test(x.textContent)); return b ? `${b.textContent.trim()} disabled=${b.disabled} aria-busy=${b.getAttribute('aria-busy')}` : 'no button'; });
    if (w === 1440) await shot(p, 'pending-1440');
    release();
    await p.getByText(/incorrect|incorrecto/i).first().waitFor({ timeout: 20000 }); await p.unroute('**/login**').catch(() => {});
    I.error = await p.evaluate(() => ({ alert: document.querySelector('[role=alert]')?.textContent.trim().slice(0, 80), invalid: [...document.querySelectorAll('[aria-invalid=true]')].map(e => e.name), focus: document.activeElement?.name || document.activeElement?.tagName, idKept: document.querySelector('input[name=employeeId]')?.value }));
    await shot(p, `error-${w}`);
    R.interactions[w] = I; await c.close();
  }
  { const c = await ctxOf(1440, 900, { forcedColors: 'active', deviceScaleFactor: 2 }), p = await c.newPage(); await p.goto(app.url + '/login', { waitUntil: 'networkidle' }); await settle(p); await shot(p, 'forced-colors-1440');
    R.logic.forcedColors = await p.evaluate(() => { const i = document.querySelector('.q-auth__brandart img'); const b = document.querySelector('.q-auth__brand'); return { img: i ? `${Math.round(i.getBoundingClientRect().width)}w outline=${getComputedStyle(i).outlineStyle}` : null, panelScroll: b ? b.scrollHeight > b.clientHeight + 1 : null }; }); await c.close(); }
  // Logic: success, Spanish, links, reduced motion
  { const c = await ctxOf(1440, 900), p = await c.newPage(); await p.goto(app.url + '/login', { waitUntil: 'networkidle' });
    await p.getByLabel('Employee ID', { exact: true }).fill('QAOWNER'); await p.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
    await Promise.all([p.waitForURL(u => u.pathname === '/app', { timeout: 30000 }), p.getByRole('button', { name: 'Sign in', exact: true }).click()]); R.logic.signIn = new URL(p.url()).pathname; await c.close(); }
  { const c = await ctxOf(1440, 900), p = await c.newPage(); await p.goto(app.url + '/login', { waitUntil: 'networkidle' });
    R.logic.links = await p.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => `${a.textContent.trim().slice(0, 30)} -> ${a.getAttribute('href')}`));
    const statuses = []; for (const href of [...new Set(await p.evaluate(() => [...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href'))))]) { const r = await p.request.get(app.url + href); statuses.push(`${href}:${r.status()}`); } R.logic.linkStatus = statuses;
    await p.getByRole('button', { name: /Español/ }).first().click().catch(async () => p.getByRole('link', { name: /Español/ }).first().click());
    await p.waitForLoadState('networkidle'); await settle(p);
    R.logic.spanish = await p.evaluate(() => ({ lang: document.querySelector('main')?.getAttribute('lang'), line: document.querySelector('.q-auth__line')?.textContent, h1: document.querySelector('h1')?.textContent, overflowX: document.documentElement.scrollWidth > innerWidth + 1, panelScroll: (b => b.scrollHeight > b.clientHeight + 1)(document.querySelector('.q-auth__brand')) }));
    await shot(p, 'spanish-1440'); await c.close(); }
  { const c = await ctxOf(1440, 900, { reducedMotion: 'reduce' }), p = await c.newPage(); await p.goto(app.url + '/login', { waitUntil: 'networkidle' }); await settle(p);
    R.logic.reducedMotion = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').map(a => a.animationName || a.constructor.name)); await c.close(); }
  await browser.close();
} finally { await writeFile(join(out, 'verify.json'), JSON.stringify(R, null, 1)); console.log('VERIFY DONE'); if (app) await app.close(); }
