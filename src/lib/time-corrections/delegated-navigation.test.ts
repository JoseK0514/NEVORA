import {expect,it} from '@rstest/core';
import {delegatedCorrectionLinks} from './delegated-navigation';
it('carries an opaque published assignment without changing the timecard return context',()=>{
 const links=delegatedCorrectionLinks('Person / A',{startDate:'2026-11-23',endDate:'2026-11-29'},'timecards','legacy:shift / A');
 expect(new URL(links.form,'https://fixture.invalid').searchParams.get('shift')).toBe('legacy:shift / A');
 expect(links.back).toBe('/app/timecards?start=2026-11-23&end=2026-11-29&shift=legacy%3Ashift%20%2F%20A#timecard-Person%20%2F%20A');
});
