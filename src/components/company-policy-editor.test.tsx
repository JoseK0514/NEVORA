import {PortalLangProvider} from '../lib/i18n/portal-lang';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,rs} from '@rstest/core';
import {projectCompanyPolicyHistory} from '../lib/business-improvements/company-policies/history';
import {policyUIRows,policyUISettings} from '../test/fixtures/company-policy-history-ui';
import {CompanyPolicyEditor,buildPolicySettings,CurrentPolicyRules} from './company-policy-editor';
rs.mock('next/navigation',()=>({useRouter:()=>({refresh:()=>{}})}));
const locations=[{id:'loc-1',name:'Northside',active:true}];
const render=(rows=policyUIRows(),payTools=true)=>renderToStaticMarkup(<CompanyPolicyEditor payTools={payTools} history={projectCompanyPolicyHistory(rows,payTools)} locations={locations} timeZone="America/Puerto_Rico"/>);
describe('Owner policy history display',()=>{
 it('uses the numerical current revision and keeps malformed older history readable',()=>{
  const html=render();expect(html).toContain('c-row__value--soft">Revision 3<');expect(html).toContain('Revision 2');/* B7 wording (NV-122): main text says "version"; History keeps revision numbers */expect(html).toContain('This version can’t be used');expect(html).toContain('Change details unavailable');expect(html).toContain('value="9"');expect(html).not.toContain('NEVER_RENDER_INVALID_PRIVATE_PAYLOAD');expect(html).not.toContain('private-invalid-key-metadata');
 });
 it('supplies each Starts on picker with its rule’s saved local minute or an empty value',()=>{
  const html=render();
  const inputs=html.match(/<input\b[^>]*>/g)??[];
  for(const key of ['lateness','earlyDeparture','missingClockIn','missingClockOut','overtimeRisk','longEntry']){
   const matches=inputs.filter(input=>input.includes('name="'+key+'.effective"'));
   expect(matches).toHaveLength(1);
   expect(matches[0]).toContain('type="hidden"');
   expect(matches[0]).toContain('value="'+(key==='lateness'?'2030-09-30T20:00':'')+'"');
  }
  expect(html).not.toContain('type="datetime-local"');
 });
 it('holds the invalid current policy until explicit earlier-valid replacement review',()=>{
  const html=render(policyUIRows(false));/* B7 wording (NV-122) */expect(html).toContain('Version 2 can’t be used');expect(html).toContain('Start from version 1');expect(html).not.toContain('name="lateness.threshold"');expect(html).not.toContain('Save policies');expect(html).not.toContain('NEVER_RENDER_INVALID_PRIVATE_PAYLOAD');
 });
 it('does not invent an empty replacement when no valid same-scope history exists',()=>{
  const html=render(policyUIRows(false).slice(1));expect(html).toContain('complete replacement');expect(html).not.toContain('name="lateness.threshold"');expect(html).not.toContain('Review revision 1');
 });
 it('shows Owner-private values that a complete replacement will preserve',()=>{
  const html=render();expect(html).toContain('Labor settings');expect(html).toContain('Owner-approved compensation reference');expect(html).toContain('12.125 USD');expect(html).toContain('900.50 USD');expect(html).toContain('owner-method');expect(html).toContain('revision 4');
 });
 it('keeps a truly empty company distinct from malformed history',()=>{
  const html=render([]);expect(html).toContain('c-row__value--soft">No changes yet<');/* Final polish (Nov 20, 2026): Save appears after a change, so an untouched draft shows none. */expect(html).not.toContain('Save policies');expect(html).toContain('data-save-on-change=""');expect(html).not.toContain('data-dirty');expect(html).not.toContain('Current revision');expect(html).toContain('No saved policy changes');
 });
 it('keeps persisted inactive scope history reachable without offering its correction',()=>{
  const html=render(policyUIRows(false,'retired-location'));expect(html).toContain('retired-location');expect(html).toContain('Historical location');
 });
});
describe('complete reviewed policy command settings',()=>{
 const form=()=>{const data=new FormData();for(const key of ['lateness','earlyDeparture','longEntry','missingClockIn','missingClockOut','overtimeRisk'])data.set(key+'.mode','inherit');return data;};
 it('preserves private labor while editing one scalar and explicit disabled attendance',()=>{
  const data=form();data.set('lateness.mode','configured');data.set('lateness.threshold','12');data.set('lateness.comparison','GT');data.set('lateness.effective','2030-09-30T20:00');data.set('earlyDeparture.mode','none');
  const result=buildPolicySettings(data,policyUISettings,'America/Puerto_Rico');expect(result.attendance).toEqual({lateness:{thresholdMinutes:12,comparison:'GT',effectiveFrom:'2030-10-01T00:00:00Z'},earlyDeparture:null});expect(result.labor).toEqual(policyUISettings.labor);expect(policyUISettings.attendance!.lateness!.thresholdMinutes).toBe(7);
 });
 it('preserves the exact saved instant on unchanged minutes and stores an edited local minute in the company zone',()=>{
  const saved='2030-11-03T05:37:46.125Z';
  const base={...policyUISettings,attendance:{lateness:{...policyUISettings.attendance!.lateness!,effectiveFrom:saved}}};
  const data=form();
  data.set('lateness.mode','configured');
  data.set('lateness.threshold','11');
  data.set('lateness.comparison','GT');
  data.set('lateness.effective','2030-11-03T01:37');
  expect(buildPolicySettings(data,base,'America/New_York').attendance?.lateness?.effectiveFrom).toBe(saved);
  data.set('lateness.effective','2030-11-03T03:41');
  const edited=buildPolicySettings(data,base,'America/New_York');
  expect(edited.attendance?.lateness?.effectiveFrom).toBe('2030-11-03T08:41:00.000Z');
  const review=renderToStaticMarkup(<CurrentPolicyRules settings={edited} scope="" timeZone="America/New_York"/>);
  expect(review).toContain('<dt>Starts on</dt><dd>Nov 3, 3:41 AM</dd>');
  data.set('lateness.effective','');
  expect(()=>buildPolicySettings(data,base,'America/New_York')).toThrow(/valid business-local time/);
 });
 it('preserves absent sections, explicit null and empty private overrides',()=>{
  expect(buildPolicySettings(form(),{version:1,labor:{rates:null,budgets:[]}},'America/Puerto_Rico')).toEqual({version:1,labor:{rates:null,budgets:[]}});
 });
 it('does not silently turn an empty custom threshold into zero',()=>{
  const data=form();data.set('lateness.mode','configured');data.set('lateness.threshold','');expect(()=>buildPolicySettings(data,policyUISettings,'America/Puerto_Rico')).toThrow(/Enter how many minutes/);
 });
});

describe('current rule comparison',()=>{
 it('shows semantic fields when the saved thresholds are unchanged',()=>{
  const threshold={thresholdMinutes:600,comparison:'GT' as const,effectiveFrom:'2030-10-01T00:00:00Z'};
  const settings={version:1 as const,attendance:{
   longEntry:{...threshold,basis:'EFFECTIVE_ELAPSED' as const,appliesTo:'OPEN' as const},
   missingClockIn:{...threshold,association:'CAPTURED_PUBLISHED_SHIFT' as const,cutoff:'AFTER_SCHEDULE_END' as const},
   missingClockOut:{...threshold,association:'CAPTURED_PUBLISHED_SHIFT' as const,cutoff:'AFTER_SCHEDULE_END' as const},
  },labor:{overtimeRisk:{...threshold,basis:'EFFECTIVE_ELAPSED_INCLUDING_BREAKS' as const,window:'BUSINESS_WEEK' as const,aggregation:'LOCATION' as const,dayBoundaryTime:'04:30',weekStartsOn:3}}};
  const html=renderToStaticMarkup(<CurrentPolicyRules settings={settings} scope="" timeZone="America/Puerto_Rico"/>);
  for(const text of ['Time basis','Effective elapsed after corrections','Currently open','Schedule association','Captured published shift',/* B7 wording (NV-122) */'Check-in window ends','After published end','Effective elapsed including breaks','Business week','At this location','Business day starts','04:30','Week starts on','Wednesday'])expect(html).toContain(text);
  expect(html).not.toContain('EFFECTIVE_ELAPSED');
 });
 it('distinguishes inherited and disabled values without inventing custom details',()=>{
  const html=renderToStaticMarkup(<CurrentPolicyRules settings={{version:1,attendance:{earlyDeparture:null}}} scope="loc-1" timeZone="America/Puerto_Rico"/>);
  expect(html).toContain('Inherit company default');expect(html).toContain('Disabled');expect(html).not.toContain('After how many minutes');
 });
});

it('explains that attendance rules do not send reminders and links to their review in both languages', () => {
  for (const lang of ['en', 'es'] as const) {
    const html = renderToStaticMarkup(<PortalLangProvider lang={lang}><CompanyPolicyEditor history={projectCompanyPolicyHistory(policyUIRows())} locations={locations} timeZone="America/Puerto_Rico" /></PortalLangProvider>);
    expect(html).toContain('href="/app?view=attendance"');
    expect(html).toContain(lang === 'en' ? 'Review clock-ins' : 'Revisar ponches');
    expect(html).toContain(lang === 'en' ? 'do not send automatic clock-in or clock-out reminders' : 'No envían recordatorios automáticos de ponche de entrada o salida');
  }
});

it('keeps attendance and overtime controls while hiding private pay sections and historic fields',()=>{
 const html=render(policyUIRows(),false);
 expect(html).toContain('name="overtimeRisk.threshold"');
 expect(html).toContain('name="lateness.threshold"');
 for (const text of ['Labor settings','12.125 USD','900.50 USD','owner-method','They never change pay']) expect(html).not.toContain(text);
});

it('holds alert-only repair when the historical version contains unfamiliar private inputs',()=>{
 const html=render(policyUIRows(false),false);
 expect(html).toContain('full policy review');
 expect(html).not.toContain('Start from version 1');
 expect(html).not.toContain('private labor');
});


it('names early clock-out thresholds relative to the scheduled end in both languages',()=>{
 const settings={version:1 as const,attendance:{earlyDeparture:{thresholdMinutes:5,comparison:'GTE' as const,effectiveFrom:'2030-10-01T00:00:00Z'}}};
 for(const [lang,label] of [['en','Minutes before the scheduled end'],['es','Minutos antes del fin del turno']] as const){
  const html=renderToStaticMarkup(<CurrentPolicyRules settings={settings} scope="" timeZone="America/Puerto_Rico" lang={lang}/>);
  expect(html).toContain(label);
 }
});
