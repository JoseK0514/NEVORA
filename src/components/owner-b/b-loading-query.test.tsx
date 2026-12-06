import {expect,it} from '@rstest/core';
import {loadingRoute,loadingShape,loadingTitle} from './b-loading';

it('keeps Later and done distinct from the Things to do loading frame',()=>{
 expect(loadingShape('/app/inbox?view=more',false)).toMatchObject({title:'Later and done',band:'strip',frame:'read'});
 expect(loadingShape('/app/inbox',false).title).toBe('Things to do');
});
it('keeps Who’s working distinct from Home while loading',()=>{
 expect(loadingShape('/app?location=loc-1&view=attendance',false)).toMatchObject({title:'Who’s working',sub:true,band:'sub',frame:'read',lift:false});
 expect(loadingShape('/app?view=attendance',true)).toEqual(loadingShape('/app',true));
});
it('keeps ordinary query parameters out of route matching',()=>{
 expect(loadingShape('/app/schedule?week=2026-12-07',false)).toEqual(loadingShape('/app/schedule',false));
 expect(loadingShape('/app/inbox?view=more&location=loc-1',false)).toEqual(loadingShape('/app/inbox?view=more',false));
});
it('localizes both query page loading titles',()=>{
 expect(loadingTitle('Later and done','es')).toBe('Después y hecho');
 expect(loadingTitle('Who’s working','es')).toBe('Quién está en turno');
});

it('keys query views independently without splitting location or week filters',()=>{
 expect(loadingRoute('/app?location=loc-1&view=attendance')).toBe('/app?view=attendance');
 expect(loadingRoute('/app/inbox?view=more&location=loc-1')).toBe('/app/inbox?view=more');
 expect(loadingRoute('/app/schedule?week=2026-12-07')).toBe('/app/schedule');
});
