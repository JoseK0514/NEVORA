import {expect,it} from '@rstest/core';
import {scheduleSettingsLinks,settingsWords} from './settings-navigation';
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
 expect(settingsWords.en.timesHelp).toContain('do not assign people');
 expect(settingsWords.es.timesHelp).toContain('no asignan personas');
});
