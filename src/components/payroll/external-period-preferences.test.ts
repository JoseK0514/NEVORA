import {expect,it} from '@rstest/core';
import type {PayrollPreferences} from '@/lib/payroll/contracts';
import {externalPeriodPreferences} from './external-period-preferences';
it('period edits preserve legacy values and payday offset without mutating saved history',()=>{
 const old:PayrollPreferences={companyName:'Original Company',language:'es',currency:'USD',schedule:{frequency:'WEEKLY',anchorDate:'2020-01-06',paydayOffsetDays:5},rules:[],automation:{prepare:true,publish:true,reminders:true,reminderLeadDays:[3]},bankProfile:'NEUTRAL_UNVERIFIED',sourceProvider:'OTHER',bankChannel:'OTHER'};
 const before=structuredClone(old),next=externalPeriodPreferences(old,'BIWEEKLY','2020-01-13','New workspace name');
 expect(old).toEqual(before);expect(next).toEqual({...before,schedule:{...before.schedule,frequency:'BIWEEKLY',anchorDate:'2020-01-13'}});
});
