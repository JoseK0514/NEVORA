import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from '@rstest/core';
import {ClockerOfflineReview,offlineFixHref,offlineInstant,parseOfflineReview,type OfflineReviewItem} from './clocker-offline-review';
import {clockerOwnerCopy} from './clocker-owner-copy';

/* The Owner's offline punches to check (Dec 8, 2026): fictional people and tablets only. */
const item=(over:Partial<OfflineReviewItem>={}):OfflineReviewItem=>({commandId:'11111111-1111-4111-8111-111111111111',employeeId:'emp-ana',employeeName:'Ana Costa',
 locationId:'loc-1',locationName:'Old San Juan',deviceName:'Front tablet',action:'CLOCK_OUT',tabletRecordedAt:'2026-12-08 21:36:00.123+00',receivedAt:'2026-12-09 02:05:00+00',reason:'late_delivery',...over});
const html=(items:OfflineReviewItem[],lang:'en'|'es'='en',more=false)=>renderToStaticMarkup(<ClockerOfflineReview timeZone="America/Puerto_Rico" lang={lang} initial={{state:'ready',items,more}}/>);
const text=(markup:string)=>markup.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').replace(/ ,/g,',');

it('reads Postgres text times as instants, as Safari needs',()=>{
 expect(offlineInstant('2026-12-08 21:36:00.123+00')).toBe('2026-12-08T21:36:00.123Z');
 expect(offlineInstant('2026-12-08T21:36:00Z')).toBe('2026-12-08T21:36:00.000Z');
 expect(offlineInstant('not a time')).toBe('not a time');
});
it('opens the person’s correction form on the week the tablet saved it, in the workplace’s time zone',()=>{
 // 9:36 PM UTC on Tuesday Dec 8 is 5:36 PM in Puerto Rico, still Dec 8.
 expect(offlineFixHref(item(),'America/Puerto_Rico')).toBe('/app/timecards/corrections/new/emp-ana?start=2026-12-07&end=2026-12-13');
 // 2:00 AM UTC on Monday Dec 14 is Sunday Dec 13 in Puerto Rico, the week before.
 expect(offlineFixHref(item({tabletRecordedAt:'2026-12-14 02:00:00+00'}),'America/Puerto_Rico')).toContain('start=2026-12-07');
});
it('lists who, what, both times, where and why, with a quiet fix and no claim that hours changed',()=>{
 const page=html([item(),item({commandId:'22222222-2222-4222-8222-222222222222',employeeName:'Luis Rivera',action:'CLOCK_IN',reason:'clock_disagreement'})]);
 expect(page).toContain('Ana Costa · Clock out');expect(page).toContain('Luis Rivera · Clock in');
 expect(text(page)).toContain('Saved on the tablet Dec 8, 5:36 PM, reached NEVORA Dec 8, 10:05 PM · Old San Juan · Front tablet');
 expect(page).toContain('data-offline-reason="late_delivery"');expect(page).toContain('It reached NEVORA more than four hours after it was saved.');
 expect(page).toContain('NEVORA couldn’t confirm the tablet’s clock.');
 expect(page).toContain('aria-label="Fix in Timecards: Ana Costa’s clock out"');
 expect(page).toContain('NEVORA didn’t add them to anyone’s hours.');
 expect(text(page)).not.toMatch(/\b(recorded|approved|added to (his|her|their) hours)\b/i);
 expect(page).not.toContain('Showing the latest 100.');expect(html([item()],'en',true)).toContain('Showing the latest 100.');
});
it('says an unknown reason plainly, and when nothing waits',()=>{
 expect(html([item({reason:'something_new'})])).toContain('NEVORA held it for you to check.');
 expect(html([])).toContain('Nothing to check');
});
it('reads in Spanish with no English words',()=>{
 const page=text(html([item()],'es'));
 expect(page).toContain('Ponches sin conexión por revisar');expect(page).toContain('Ana Costa · Salida');expect(page).toContain('Guardado en la tableta');
 expect(page).toContain('Llegó a NEVORA más de cuatro horas después de guardarse.');
 expect(page.replace(/Ana Costa|Old San Juan|Front tablet/g,'')).not.toMatch(/\b(Saved|reached|Fix|Timecards|Refresh|hours|tablet)\b/);
});
it('refuses a reply that isn’t the contract',()=>{
 expect(()=>parseOfflineReview({state:'ready',items:[{...item(),employeeName:7}],more:false})).toThrow();
 expect(()=>parseOfflineReview({state:'ready',items:Array.from({length:101},()=>item()),more:true})).toThrow();
 expect(parseOfflineReview({state:'ready',items:[item()],more:false}).state).toBe('ready');
});
it('keeps English and Spanish keys in step, with no exclamation marks or em dashes',()=>{
 const keys=(o:object)=>Object.keys(o).filter(k=>k.startsWith('offline')).sort();
 expect(keys(clockerOwnerCopy.es)).toEqual(keys(clockerOwnerCopy.en));
 expect(Object.keys(clockerOwnerCopy.es.offlineReasons).sort()).toEqual(Object.keys(clockerOwnerCopy.en.offlineReasons).sort());
 const all=JSON.stringify([clockerOwnerCopy.en,clockerOwnerCopy.es].map(c=>Object.fromEntries(Object.entries(c).filter(([k])=>k.startsWith('offline')))));
 expect(all).not.toMatch(/[!¡—]/);
});
