import type {PayrollPreferences} from '@/lib/payroll/contracts';

/** Period edits must not erase retained legacy policy, automation or bank history. */
export function externalPeriodPreferences(preferences:PayrollPreferences,frequency:PayrollPreferences['schedule']['frequency'],anchorDate:string,companyName:string):PayrollPreferences{
 return {...preferences,companyName:preferences.companyName||companyName,schedule:{...preferences.schedule,frequency,anchorDate}};
}
