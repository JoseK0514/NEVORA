import {expect,it} from '@rstest/core';
import {scheduleSettingsLinks,settingsWords,coverageRemovalReturn} from './settings-navigation';
it('keeps the selected week location and day through tools',()=>{
 const context='/app/schedule?week=2030-10-07&location=loc-1&day=2030-10-08';
 const links=scheduleSettingsLinks('2030-10-07',context);
 expect(links.context).toBe(context);
 for(const key of ['settings','times','activity'] as const) expect(new URL(links[key],'https://example.invalid').searchParams.get('rosterReturn')).toBe(context);
});
it('rejects external, noncanonical and different-week return links',()=>{
 for(const value of ['https://evil.invalid','/app/schedule?week=2030-10-07&next=evil','/app/schedule?week=2030-09-30']) expect(scheduleSettingsLinks('2030-10-07',value).context).toBe('/app/schedule?week=2030-10-07');
});
it('describes recurring staffing rather than suggesting assignments were made in both languages',()=>{
 expect(settingsWords.en.timesHelp).toContain('Assign people in Schedule');
 expect(settingsWords.es.timesHelp).toContain('Asigna personas en Horario');
});
it('preserves canonical roster context after removing a recurring period without permitting arbitrary redirects',()=>{
 const context='/app/schedule?week=2037-02-02&location=loc-1&day=2037-02-03';
 const result=new URL(coverageRemovalReturn(context),'https://example.invalid');
 expect(result.pathname).toBe('/app/schedule/settings');
 expect(result.searchParams.get('windowDeleted')).toBe('1');
 expect(result.searchParams.get('week')).toBe('2037-02-02');
 expect(result.searchParams.get('rosterReturn')).toBe(context);
 for(const invalid of [null,'https://evil.invalid','/app/schedule?week=2037-02-02&next=evil']) expect(coverageRemovalReturn(invalid)).toBe('/app/schedule/settings?windowDeleted=1');
});
