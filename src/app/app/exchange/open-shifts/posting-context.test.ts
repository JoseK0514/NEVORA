import {expect,it} from '@rstest/core';
import {postingContext} from './posting-context';
it('retains an explicit schedule day and only a location offered by the authorized reader',()=>{
 expect(postingContext('/app/schedule?week=2030-10-07&location=one&day=2030-10-09',[{id:'one'}])).toEqual({date:'2030-10-09',locationId:'one'});
 expect(postingContext('/app/schedule?week=2030-10-07&location=other',[{id:'one'}])).toEqual({date:'2030-10-07',locationId:undefined});
});
it('does not invent context from malformed or external return links',()=>{
 for(const href of [undefined,'https://example.com/app/schedule?week=2030-10-07','/app/schedule?week=wrong','/app/schedule?week=2030-10-07&day=2030-10-20']) expect(postingContext(href,[{id:'one'}])).toEqual({});
});
it('keeps all-locations distinct from a real location',()=>{
 expect(postingContext('/app/schedule?week=2030-10-07&location=all',[{id:'one'}])).toEqual({date:'2030-10-07',locationId:undefined});
});
