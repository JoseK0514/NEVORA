import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,rs} from '@rstest/core';
rs.mock('next/navigation',()=>({useRouter:()=>({refresh:()=>{}})}));
import {OwnTimeOff,ownDates,ownDetail,ownProblem,type OwnTimeOffRow} from './own-time-off';
import {OWN_TIME_OFF_COPY} from './own-time-off-copy';
import {keyPaths} from '@/components/copy-key-paths.test-support';

const en=OWN_TIME_OFF_COPY.en,es=OWN_TIME_OFF_COPY.es;
const allDay:OwnTimeOffRow={id:'11111111-1111-4111-8111-111111111111',startDate:'2026-12-14',endDate:'2026-12-16',status:'APPROVED',ownChange:true};
const partial:OwnTimeOffRow={id:'22222222-2222-4222-8222-222222222222',startDate:'2026-12-21',endDate:'2026-12-21',startTime:'09:00',endTime:'12:00',status:'APPROVED',ownChange:true,reason:'Fictional dentist visit'};
const html=(rows:readonly OwnTimeOffRow[]|null,enabled=true,lang:'en'|'es'='en')=>renderToStaticMarkup(<OwnTimeOff rows={rows} enabled={enabled} lang={lang}/>);

describe('the Owner’s own time off on the web (Dec 8, 2026)',()=>{
  it('keeps English and Spanish in step',()=>{expect(keyPaths(es)).toEqual(keyPaths(en));});
  it('says dates and the decision the way the iPhone does',()=>{
    expect(ownDates(allDay,'en')).toBe('Mon, Dec 14 – Wed, Dec 16');
    expect(ownDetail(allDay,en,'en')).toBe('All day · Approved · Own change');
    expect(ownDetail(partial,en,'en')).toBe('9:00 AM – 12:00 PM · Approved · Own change');
    expect(ownDetail(allDay,es,'es')).toBe('Todo el día · Aprobado · Cambio propio');
  });
  it('lists saved time off newest first, with the note, and offers Add time off',()=>{
    const page=html([allDay,partial]);
    expect(page).toContain('>Add time off<');
    expect(page.indexOf('Dec 21')).toBeLessThan(page.indexOf('Dec 14'));
    expect(page).toContain('Fictional dentist visit');
    expect(page).not.toMatch(/Withdraw|Waiting|Cancel request/);
  });
  it('says when nothing is saved, and when the read failed (never “none” for a failure)',()=>{
    expect(html([])).toContain(en.emptyTitle);
    const failed=html(null);expect(failed).toContain(en.failedTitle);expect(failed).not.toContain(en.emptyTitle);
  });
  it('says time off is off, with no form, when the company turned it off',()=>{
    const off=html([],false);expect(off).toContain(en.turnedOff);expect(off).not.toContain('>Add time off<');expect(off).not.toContain(en.emptyTitle);
  });
  it('reads in Spanish',()=>{const page=html([allDay],true,'es');expect(page).toContain('Añadir días libres');expect(page).toContain('Cambio propio');});
  it('turns each server answer into words, keeping an unanswered save retryable',()=>{
    expect(ownProblem(409,{state:'conflict',reason:'pto_overlap'},en)).toEqual({message:en.errors.pto_overlap,tone:'red'});
    expect(ownProblem(409,{state:'conflict',reason:'pto_balance'},en).message).toBe(en.errors.pto_balance);
    expect(ownProblem(409,{state:'conflict'},en).message).toBe(en.errors.conflict);
    expect(ownProblem(400,{state:'invalid'},en).message).toBe(en.errors.invalid);
    expect(ownProblem(403,{state:'disabled'},en).message).toBe(en.errors.disabled);
    expect(ownProblem(403,null,en).message).toBe(en.errors.denied);
    expect(ownProblem(503,{state:'unavailable'},en)).toEqual({message:en.errors.unknown,tone:'amber'});
    expect(ownProblem(null,null,en)).toEqual({message:en.errors.offline,tone:'amber'});
  });
  it('uses no exclamation marks or em dashes in either language',()=>{
    const all=JSON.stringify([en,es,en.savedLine('x'),es.savedLine('x')]);expect(all).not.toMatch(/[!¡—]/);
  });
});
