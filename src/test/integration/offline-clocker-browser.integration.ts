import { createHash, randomBytes } from 'node:crypto';
import { expect, it } from '@rstest/core';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { registerClockerDevice, redeemClockerEnrollment, setClockerDeviceSignInMode } from '../../lib/clocker/devices.server';
import { setEmployeeClockerPin } from '../../lib/clocker/pins.server';
import type { SqlExecutor } from '../../lib/notifications/types';
import { createOwnedNextApp } from './owned-next-app';
import { OWNED_COLLAB_ORIGIN } from './owned-collab-origin';
import { startOwnedTlsProxy } from './owned-tls-proxy';

const runtime = createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE ?? resolve('tools/ci-browser-runtime/package.json'))('playwright');
const pinKey = Buffer.alloc(32, 61);
const ownerToken = randomBytes(32).toString('base64url');
const owner = { employeeId: 'offline-browser-owner', sessionTokenHash: createHash('sha256').update(ownerToken).digest('hex') };

async function initialize(executor: SqlExecutor) {
  const query = (text: string, values: unknown[] = []) => executor.query({ text, values });
  await query(`INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES
    ('offline-browser-owner','Fictional','Owner','5550101','OWNER','loc-1'),
    ('offline-browser-chromium','Avery','Fictional','5550102','EMPLOYEE','loc-1'),
    ('offline-browser-webkit','Blair','Fictional','5550103','EMPLOYEE','loc-1'),
    ('offline-browser-unseen','Casey','Fictional','5550104','EMPLOYEE','loc-1')`);
  await query("INSERT INTO employee_location_eligibility SELECT id,'loc-1' FROM employees WHERE id LIKE 'offline-browser-%'");
  await query("INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
    [owner.sessionTokenHash, owner.employeeId]);
  for (const file of ['0031_native_payroll.sql', '0032_company_access_invitations.sql']) {
    await query(await readFile('db/migrations/' + file, 'utf8'));
  }
  for (const employeeId of ['offline-browser-chromium', 'offline-browser-webkit', 'offline-browser-unseen']) {
    await setEmployeeClockerPin(owner, { employeeId, pin: employeeId.endsWith('unseen') ? '4567' : employeeId.endsWith('webkit') ? '6789' : '0123', expectedVersion: 0 }, pinKey, executor);
  }
}

it('reloads and opens a fresh offline kiosk page, then verifies the enrolled picker and saves through IndexedDB', async () => {
  const evidence = process.env.NEVORA_CLOCKER_OFFLINE_EVIDENCE;
  if (!evidence) throw Error('Select external Clocker browser evidence');
  const app = await createOwnedNextApp(evidence, {
    production: true, portalHttpsOrigin: OWNED_COLLAB_ORIGIN, releaseProfile: 'first', clockerPinKey: pinKey.toString('hex'),
    clockerPunchEnabled: true, clockerOfflineEnabled: true, initializeDatabase: ({ executor }) => initialize(executor),
  });
  let upstreamUnavailable=false;
  const proxy=await startOwnedTlsProxy({[OWNED_COLLAB_ORIGIN]:app.url},()=>upstreamUnavailable).catch(async error=>{
    await app.close();
    throw error;
  });
  const checks = [];
  try {
    for (const [engine, givenName, pin] of [['chromium', 'Avery', '0123'], ['webkit', 'Blair', '6789']]) {
      const tablet = await registerClockerDevice(owner, { locationId: 'loc-1', name: 'Fictional ' + engine }, app.database.executor);
      const active = await redeemClockerEnrollment({ locationKey: '2', enrollmentToken: tablet.enrollmentToken }, app.database.executor);
      await setClockerDeviceSignInMode(owner, { deviceId: active.device.id, expectedVersion: active.device.version, signInMode: 'NAME_PICKER' }, app.database.executor);
      const browser = await runtime[engine].launch(engine==='chromium'?{args:['--ignore-certificate-errors']}:{});
      try {
        const context = await browser.newContext({
          proxy:{server:proxy.server},ignoreHTTPSErrors:true,viewport:{width:engine==='webkit'?390:1024,height:844},
          hasTouch:true,locale:'en-US',reducedMotion:'reduce',
        });
        await context.addCookies([{ name: '__Host-nevora_clocker', value: active.credential, url: OWNED_COLLAB_ORIGIN,
          httpOnly: true, secure: true, sameSite: 'Strict' }]);
        let page = await context.newPage();
        const pageErrors: string[] = [];
        const observe = () => page.on('pageerror', (error: Error) => pageErrors.push(error.message));
        observe();
        const path = OWNED_COLLAB_ORIGIN + '/clocker/2';
        const cacheReady = async () => page.waitForFunction(async () => {
          if (!navigator.serviceWorker.controller) return false;
          return Boolean(await (await caches.open('nevora-clocker-shell-v1')).match('/clocker-offline-shell'));
        }, undefined, { timeout: 30000 });
        const select = async (name: string, stage: string) => {
          try { await page.getByRole('button', { name: new RegExp(name + '\\b') }).click({timeout: 15000}); }
          catch (error) {
            await writeFile(join(evidence, engine+'-'+stage+'.json'),JSON.stringify({
              pathname: new URL(page.url()).pathname, text: (await page.locator('body').innerText()).slice(0,1400), pageErrors,
            },null,2));
            throw error;
          }
        };
        const enterPin = async () => {
          for (const digit of pin) await page.getByRole('button', { name: 'Number ' + digit, exact: true }).click();
          await page.getByRole('button', { name: 'Continue', exact: true }).click();
        };
        await page.goto(path);
        await cacheReady();
        await select(givenName,'online');
        const grant = page.waitForResponse(async (response: { url(): string; ok(): boolean; request(): { postDataJSON(): unknown } }) =>
          response.url().endsWith('/offline') && response.ok() && (response.request().postDataJSON() as { operation?: string })?.operation === 'grant');
        await enterPin();
        await grant;
        await page.getByRole('button', { name: 'Clock in', exact: true }).waitFor();
        // Waiting for the cached grant in IndexedDB, independent of the UI's online PIN state.
        await page.waitForFunction(async () => {
          const db = await new Promise<IDBDatabase>((done,reject)=>{
            const request = indexedDB.open('nevora.clocker.recovery');
            request.onsuccess = () => done(request.result);
            request.onerror = () => reject(request.error);
          });
          try {
            const read = (key: string): Promise<unknown> => new Promise((done,reject)=>{
              const request = db.transaction('offline').objectStore('offline').get(key);
              request.onsuccess = () => done(request.result);
              request.onerror = () => reject(request.error);
            });
            const envelope = await read('vault:2') as {iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer};
            const keys = await read('keys:2') as {encryption: CryptoKey};
            if (!envelope || !keys) return false;
            const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:envelope.iv,
              additionalData:new TextEncoder().encode('nevora-clocker-offline:2')},keys.encryption,envelope.ciphertext);
            return JSON.parse(new TextDecoder().decode(bytes)).admissions.some((entry: { picker?: unknown }) => !!entry.picker);
          } finally{db.close();}
        }, undefined, {timeout:5000});
        // WebKit’s proxy-backed offline emulation stops the navigation before
        // service-worker dispatch. Cut the owned upstream instead to exercise
        // the same worker fallback directly, with no network data available.
        if(engine==='webkit')upstreamUnavailable=true;
        else await context.setOffline(true);
        await page.reload({ waitUntil: 'load' });
        await page.locator('[data-clocker-public-shell]').waitFor();
        await select(givenName,'reload');
        expect(await page.getByRole('button', { name: /Casey/ }).count()).toBe(0);
        await enterPin();
        await page.getByRole('button',{name:'Clock in',exact:true}).click();
        await page.getByRole('heading', { name: 'Clock in saved on this tablet' }).waitFor();
        await page.close();
        page = await context.newPage();
        observe();
        await page.goto(path,{waitUntil:'load'});
        await select(givenName,'new-page');
        await enterPin();
        await page.getByRole('button',{name:'Clock out',exact:true}).click();
        await page.getByRole('button',{name:'Confirm clock out'}).click();
        await page.getByRole('heading',{name:'Clock out saved on this tablet'}).waitFor();
        const stored = await page.evaluate(async () => {
          const found = await (await caches.open('nevora-clocker-shell-v1')).match('/clocker-offline-shell');
          return found?.text();
        });
        expect(stored).toContain('data-clocker-public-shell');
        expect(stored).not.toMatch(/Avery|Blair|Casey|nev_dev_|offline-browser-owner/);
        await page.getByRole('button',{name:'Done',exact:true}).click();
        if(engine==='webkit')upstreamUnavailable=false;
        else await context.setOffline(false);
        await expect.poll(() => app.database.executor.query({text:
          "SELECT action,outcome FROM clocker_offline_punches WHERE device_id=$1 ORDER BY tablet_recorded_at",values:[active.device.id]}),
        {timeout:30000,interval:150}).toEqual([{action:'CLOCK_IN',outcome:'review_required'},{action:'CLOCK_OUT',outcome:'review_required'}]);
        if(engine==='chromium'){
          const ownerContext=await browser.newContext({proxy:{server:proxy.server},ignoreHTTPSErrors:true,viewport:{width:390,height:844}});
          try{
            await ownerContext.addCookies([{name:'fuel_session',value:ownerToken,url:OWNED_COLLAB_ORIGIN,secure:true,httpOnly:true}]);
            const ownerPage=await ownerContext.newPage();
            await ownerPage.goto(OWNED_COLLAB_ORIGIN+'/app/clocker-recovery');
            const review=ownerPage.locator('#clocker-offline-review');
            const resolve=review.getByRole('button',{name:'Mark resolved: Avery Fictional'});
            await resolve.first().waitFor();
            expect(await resolve.count()).toBe(2);
            await resolve.first().click();
            const dismiss=review.getByRole('button',{name:'Dismiss: Avery Fictional'});
            await expect.poll(()=>dismiss.count(),{timeout:8000,interval:100}).toBe(1);
            await dismiss.click();
            await review.getByText('Nothing to check',{exact:true}).waitFor();
            await review.getByText('Reviewed offline punches',{exact:true}).click();
            await review.getByText('Resolved · Fictional Owner',{exact:true}).waitFor();
            await review.getByText('Dismissed · Fictional Owner',{exact:true}).waitFor();
            expect(await ownerPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
            await ownerPage.screenshot({path:join(evidence,'owner-reviewed-punches-phone.png')});
          } finally { await ownerContext.close(); }
          const native=await runtime.request.newContext({proxy:{server:proxy.server},ignoreHTTPSErrors:true});
          try{
            const response=await native.get(OWNED_COLLAB_ORIGIN+'/api/mobile/v1/owner/clocker-recovery/offline',{
              headers:{authorization:'Bearer '+ownerToken},
            });
            expect(response.status()).toBe(200);
            const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
            expect(await response.json()).toMatchObject({state:'ready',items:[],history:expect.arrayContaining([
              expect.objectContaining({decision:'RESOLVED',resolvedAt:expect.stringMatching(iso),tabletRecordedAt:expect.stringMatching(iso)}),
              expect.objectContaining({decision:'DISMISSED',receivedAt:expect.stringMatching(iso)}),
            ])});
          } finally { await native.dispose(); }
        }
        await page.setViewportSize({width:390,height:844});
        await page.goto(path);
        await select(givenName,'online-spacing');
        await enterPin();
        await page.getByRole('button',{name:'Clock in',exact:true}).click();
        await page.getByRole('heading',{name:'Clock in recorded'}).waitFor();
        await page.getByRole('button',{name:'Done',exact:true}).click();
        await select(givenName,'online-spacing-active');
        await enterPin();
        const status = page.locator('[data-clocker-status][data-state=on]');
        await status.waitFor();
        expect(await status.evaluate((el: HTMLElement) => {
          const row = el.parentElement!;
          const detail = row.querySelector('time')?.parentElement;
          const style = getComputedStyle(el);
          return { online: !row.hasAttribute('data-offline'), since: Boolean(detail),
            margin: [style.marginBlockStart, style.marginBlockEnd], rowGap: getComputedStyle(row).rowGap };
        })).toEqual({ online: true, since: true, margin: ['0px', '0px'], rowGap: '4px' });
        checks.push({ engine, reload:true, newPage:true, picker:true, durablePunches:2, ownerReview:engine==='chromium', onlinePhoneSpacing:true });
        await writeFile(join(evidence,'clocker-reload.json'),JSON.stringify(checks,null,2));
      } finally { await browser.close(); }
    }
  } finally { try { await proxy.close(); } finally { await app.close(); } }
});
