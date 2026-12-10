import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from '@rstest/core';
import {readFile} from 'node:fs/promises';
import {CLOCKER_COPY,clockerText} from './clocker-copy';
import {ClockerPresentation} from './clocker-language';
import {ClockerOfflinePanel,OFFLINE_SAVED_TITLES} from './clocker-offline-panel';
import type {OfflineCaptureGrant} from '../lib/clocker/offline-journal.browser';

/* Clocker during outages (Dec 8, 2026; Codex contract §2). The offline screen in English and Spanish: what it offers for the
 * person's state, and that it never says a punch was recorded (it is saved on the tablet until it syncs). */
const rest={id:'rest-1',version:2,name:'Rest',category:'REST' as const,targetMinutes:10,active:true};
const grant=(working:boolean):OfflineCaptureGrant=>({state:'ready',grant:'g',subject:'a'.repeat(64),serverNow:'2026-12-08T14:00:00.000Z',expiresAt:'2026-12-09T02:00:00.000Z',
 snapshot:working?{revision:9,entry:{id:'entry-1',locationId:'loc-1',clockInAt:'2026-12-08T13:00:00.000Z',status:'CLOCKED_IN',version:3},break:null}:{revision:4,entry:null,break:null},
 allowedActions:[],breakTypes:[rest]});
const panel=(working:boolean,lang:'en'|'es'='en')=>renderToStaticMarkup(<ClockerPresentation initialLocale={lang}>
 <ClockerOfflinePanel capture={grant(working)} pending={[]} timeZone="America/Puerto_Rico" onSave={async()=>null} onDone={()=>{}}/></ClockerPresentation>);
const text=(html:string)=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');

it('offers Clock in to someone off the clock, and says the tablet is offline and keeps the punch',()=>{
 const html=panel(false);
 expect(html).toContain('data-clocker-offline-panel=""');expect(html).toContain('>Record your time<');
 expect(html.match(/data-clocker-action/g)?.length).toBe(1);expect(html).toMatch(/data-kind="primary" aria-label="Clock in"/);
 expect(text(html)).toContain('This tablet is offline. What you record is saved on this tablet and sent to NEVORA when the connection returns.');
});
it('leads with Clock out for someone working, with Start break second, and their start time',()=>{
 const html=panel(true);
 expect(html.indexOf('aria-label="Clock out"')).toBeLessThan(html.indexOf('aria-label="Start break"'));
 expect(html).toMatch(/data-kind="primary" aria-label="Clock out"/);expect(html).toContain('dateTime="2026-12-08T13:00:00.000Z"');
});
it('never says recorded, confirmed or approved on the offline screen',()=>{
 for(const working of [false,true])expect(text(panel(working))).not.toMatch(/recorded|confirmed|approved|Time saved/i);
 expect(Object.values(OFFLINE_SAVED_TITLES).join(' ')).not.toMatch(/recorded/i);
});
it('reads fully in Spanish',()=>{
 const html=text(panel(true,'es'));
 expect(html).toContain('Registra tu tiempo');expect(html).toContain('Ponchar salida');expect(html).toContain('Esta tableta está sin conexión.');
 expect(html).not.toMatch(/\b(Record|saved|tablet|Clock|Done|This screen)\b/);
});
it('has a Spanish line for every offline line, including the saved titles, stops and counts',async()=>{
 const gate=await readFile(new URL('./clocker-pin-gate.tsx',import.meta.url),'utf8');
 const stops=[...gate.matchAll(/(?:title|line):'([^']+)'/g)].map(m=>m[1]);
 const counts=[...gate.matchAll(/'((?:1|\{count\}) punch[^']+)'/g)].map(m=>m[1]);
 expect(stops.length).toBe(10);expect(counts.length).toBe(4);
 const all=[...Object.values(OFFLINE_SAVED_TITLES),...stops,...counts,'NEVORA can’t be reached right now.','You can still clock in and out. Punches are saved on this tablet and sent when the connection returns.'];
 expect(all.filter(line=>!(line in CLOCKER_COPY))).toEqual([]);
 expect(clockerText('es','{count} punches are saved on this tablet.',{count:3})).toBe('3 ponches están guardados en esta tableta.');
 expect(all.map(line=>CLOCKER_COPY[line]).join(' ')+all.join(' ')).not.toMatch(/[!¡—]/);
});
