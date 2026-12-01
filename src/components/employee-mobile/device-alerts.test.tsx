import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from '@rstest/core';
import type {DeviceSnapshot} from '../../lib/notifications/device-client';
import {EmployeeAlertsB} from '../employee-b/account-b-client';
const ready:DeviceSnapshot={state:'ready',server:{supported:true,enabled:false,configurationAvailable:true,testAllowed:false},standalone:true,capabilities:{secure:true,push:true,notifications:true,serviceWorker:true,requiresStandalone:false,installPrompt:false}};
async function view(snapshot:DeviceSnapshot|null,options:Record<string,unknown>={}){const m=await import('./device-alerts').catch(()=>({}));expect(m).toHaveProperty('EmployeeDeviceAlertsView');return renderToStaticMarkup(createElement((m as typeof import('./device-alerts')).EmployeeDeviceAlertsView,{snapshot,paused:false,enabled:true,canInstall:false,confirm:false,onEnable:()=>{},onRefresh:()=>{},onPostpone:()=>{},onInstall:()=>{},onReview:()=>{},onKeep:()=>{},onTurnOff:()=>{},onTest:()=>{},...options}));}
it('current-device setup offers explicit consent without employee topic or other-device controls',async()=>{
 const html=await view(ready);expect(html).toContain('Turn on alerts');expect(html).toContain('Not now');expect(html).not.toMatch(/type="checkbox"|role="switch"|Other devices|Quiet hours|SMS/);
 expect(await view(ready,{paused:true})).not.toContain('Turn on alerts');expect(await view(ready,{enabled:false})).not.toContain('Turn on alerts');
});
it('settled feature-off and paused states are not announced as busy',async()=>{
 expect(await view(null,{enabled:false})).toContain('aria-busy="false"');
 expect(await view(null,{paused:true})).toContain('aria-busy="false"');
 expect(await view(null)).toContain('aria-busy="true"');
});
it('an uncertain cleanup offers original recovery without an enabled claim or test command',async()=>{
 const html=await view({...ready,state:'error',cleanupPending:true,server:{...ready.server,enabled:true,ownershipGeneration:'original',testAllowed:true,localOwned:false},message:'Server cleanup is pending.'});
 expect(html).toContain('block NEVORA notifications in your device or browser settings');expect(html).not.toContain('Server cleanup is pending.');expect(html).toContain('Alerts may still be on');expect(html).toContain('Retry turn off');expect(html).toContain('latest status');expect(html).not.toContain('Test notification');expect(html).not.toContain('Alerts are on');
});
it('only verified enabled ownership exposes the gated test and removal explains its scope',async()=>{
 const snapshot:DeviceSnapshot={...ready,state:'enabled',server:{...ready.server,enabled:true,ownershipGeneration:'own',localOwned:true,testAllowed:true}};
 expect(await view(snapshot)).toContain('Test notification');
 const html=await view(snapshot,{confirm:true});expect(html).toContain('Keep current setup');expect(html).toContain('Turn off alerts');expect(html).toContain('browser permission');expect(html).not.toContain('Test notification');
 expect(await view({...snapshot,accessChanged:true})).not.toContain('Test notification');
});
const phone=(snapshot:DeviceSnapshot|null,options:Record<string,unknown>={})=>renderToStaticMarkup(createElement(EmployeeAlertsB,{snapshot,paused:false,enabled:true,canInstall:false,confirm:false,onEnable:()=>{},onRefresh:()=>{},onPostpone:()=>{},onInstall:()=>{},onReview:()=>{},onKeep:()=>{},onTurnOff:()=>{},onTest:()=>{},...options}));
it('names the device section by its visible heading as the alert status changes',()=>{
 for(const snapshot of [null,ready]){
  const html=phone(snapshot);
  expect(html).toContain('aria-labelledby="b-device-card-title"');
  expect(html).toContain('<h2 id="b-device-card-title">This device</h2>');
 }
});
it('Direction B phone screen: workplace alerts off is a grey Unavailable chip with the note in the card',()=>{
 const html=phone(null,{enabled:false});
 for(const value of ['Alerts on this device','Only on this phone or computer','This device','>Unavailable<','Your workplace hasn’t turned on device alerts','Your notifications always stay in NEVORA, and your phone’s settings can turn off every alert.'])expect(html).toContain(value);
 expect(html).toContain('href="/app/notifications"');expect(html).toContain('b-chip b-chip--grey');expect(html).not.toContain('Turn on alerts');expect(html).not.toContain('aria-busy');
});
it('Direction B phone screen: every other state keeps its words and real controls',()=>{
 const setup=phone(ready);expect(setup).toContain('Turn on alerts');expect(setup).toContain('Not now');expect(setup).toContain('>Off<');expect(setup).not.toMatch(/type="checkbox"|role="switch"/);
 expect(phone(null)).not.toContain('aria-busy');expect(phone(null)).toContain('Checking permission and this device’s enrollment…');
 const enabled:DeviceSnapshot={...ready,state:'enabled',server:{...ready.server,enabled:true,ownershipGeneration:'own',localOwned:true,testAllowed:true}};
 const on=phone(enabled);expect(on).toContain('>On<');expect(on).toContain('Test notification');expect(on).toContain('Turn off alerts');
 const review=phone(enabled,{confirm:true});expect(review).toContain('Turn off alerts here?');expect(review).toContain('Keep current setup');expect(review).not.toContain('Test notification');
 expect(phone({...ready,state:'denied'})).toContain('>Blocked<');
 const cleanup=phone({...ready,state:'error',cleanupPending:true,server:{...ready.server,enabled:true,ownershipGeneration:'original',testAllowed:true,localOwned:false},message:'Server cleanup is pending.'});
 expect(cleanup).toContain('Alerts may still be on');expect(cleanup).toContain('Retry turn off');expect(cleanup).not.toContain('Test notification');expect(cleanup).not.toContain('Server cleanup is pending.');
 expect(phone({...enabled,accessChanged:true})).toContain('href="/login"');
 expect(phone(ready,{ending:true})).toContain('Signing out…');
});

// Inspection Dec 1, 2026 (build 1320): one solid teal main action, a quiet red Turn off, the message inside the card,
// the stay-in-NEVORA note only while alerts are off, and status regions from the first render.
const enabledSnapshot:DeviceSnapshot={...ready,state:'enabled',server:{...ready.server,enabled:true,ownershipGeneration:'own',localOwned:true,testAllowed:true}};
const teal=(html:string)=>html.match(/b-btn b-btn--teal/g)??[];
it('the error state has one solid teal main action, Turn off as a quiet red row and its message inside the card',()=>{
 const html=phone({...ready,state:'error',server:{...ready.server,enabled:true,ownershipGeneration:'own'},message:'Device setup is unavailable.'});
 expect(teal(html)).toHaveLength(1);expect(html).toMatch(/b-btn--teal[^>]*>.*Check again/);
 expect(html).toContain('class="eb-textbtn eb-textbtn--danger">Turn off alerts<');expect(html).not.toContain('eb-btn-outline-danger');
 const card=html.slice(html.indexOf('id="b-device-card"'),html.indexOf('</section>'));
 expect(card).toContain('Setup could not finish. You can ask your manager for help.');expect(html).not.toContain('class="eb-feedback"');
 expect(html).not.toContain('Your notifications always stay in NEVORA');
});
it('status regions exist from the first render, before any text arrives',()=>{
 for(const snapshot of [null,ready,enabledSnapshot]){
  const html=phone(snapshot);
  expect(html).toContain('<span class="b-notice__s" role="status">');expect(html).toMatch(/<div tabindex="-1" class="eb-live" role="status">/);
 }
 expect(phone(ready)).toMatch(/<div tabindex="-1" class="eb-live" role="status"><\/div>/);
});
it('says notifications stay in NEVORA only while alerts are off here',()=>{
 const note='Your notifications always stay in NEVORA, and your phone’s settings can turn off every alert.';
 expect(phone(ready)).toContain(note);expect(phone({...ready,state:'denied'})).toContain(note);
 expect(phone(enabledSnapshot)).not.toContain(note);expect(phone(null)).not.toContain(note);
 expect(phone(null,{enabled:false}).split(note)).toHaveLength(2);
});
it('while a request runs no main action is offered twice, and the review says what turning off changes',()=>{
 const pending=phone({...ready,state:'pending'});expect(teal(pending)).toHaveLength(0);expect(pending).toContain('Finishing your device request…');
 const review=phone(enabledSnapshot,{confirm:true});
 expect(review).toContain('You’ll stop getting schedule changes, request answers and updates on this phone or computer. You’ll still see them in Notifications.');
 const on=phone(enabledSnapshot);expect(teal(on)).toHaveLength(0);expect(on).toMatch(/b-btn--quiet b-btn--full[^>]*>.*Test notification/);
});
it('Spanish: the chip and the title say "desactivadas" alike, and the band says where the setting applies',async()=>{
 const {PortalLangProvider}=await import('@/lib/i18n/portal-lang');
 const html=renderToStaticMarkup(<PortalLangProvider lang="es"><EmployeeAlertsB snapshot={ready} paused={false} enabled canInstall={false} confirm={false} onEnable={()=>{}} onRefresh={()=>{}} onPostpone={()=>{}} onInstall={()=>{}} onReview={()=>{}} onKeep={()=>{}} onTurnOff={()=>{}} onTest={()=>{}}/></PortalLangProvider>);
 expect(html).toContain('b-chip--grey">Desactivadas<');expect(html).toContain('Las alertas están desactivadas');expect(html).toContain('Solo en este teléfono o computadora');expect(html).not.toContain('Apagadas');
});
