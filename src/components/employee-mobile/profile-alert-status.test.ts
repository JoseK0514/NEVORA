import {expect,it} from '@rstest/core';
import {profileAlertStatus} from './use-profile-alert-status';

it('only describes current, confirmed device states as on or off',()=>{
 expect(profileAlertStatus('en','enabled')).toBe('Alerts are on');
 expect(profileAlertStatus('en','ready')).toBe('Alerts are off');
 expect(profileAlertStatus('en','pending')).toBe('Checking this device…');
 expect(profileAlertStatus('en','enabled',true)).toBe('Alerts may still be on');
 expect(profileAlertStatus('en','enabled',true,true)).toBe('Your access changed');
 expect(profileAlertStatus('en','error')).toBe('We couldn’t verify this device');
 expect(profileAlertStatus('es','ready')).toBe('Las alertas están desactivadas');
});
