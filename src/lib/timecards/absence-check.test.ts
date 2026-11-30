import {expect,it} from '@rstest/core';
import {parseAbsenceSelection,parseAbsenceCheck,absenceRequestHref} from './absence-check';
const selection={employeeId:'E',assignmentId:'revision:shift',locationId:'L',startDate:'2026-09-21',endDate:'2026-09-27'};
it('preserves exact opaque assignment identity and validated period',()=>{expect(parseAbsenceSelection(selection)).toEqual(selection);});
it.each([{...selection,startDate:'2026-02-30'},{...selection,employeeId:''},{...selection,assignmentId:'x\n'},{...selection,extra:true}])('rejects malformed selection %j',v=>expect(()=>parseAbsenceSelection(v)).toThrow());
it('accepts only bounded private read envelopes and exact request destinations',()=>{
 const id='12345678-1234-1234-1234-123456789abc';
 expect(parseAbsenceCheck({state:'ready',requestId:id,validForMs:4000})).toEqual({state:'ready',requestId:id,validForMs:4000});
 expect(absenceRequestHref(id)).toBe(`/app/exchange?tab=pending&requestId=${id}#request-${id}`);
 for(const v of [{state:'ready',requestId:'/other',validForMs:1},{state:'ready',requestId:null,validForMs:0},{state:'unavailable',requestId:id}])expect(()=>parseAbsenceCheck(v)).toThrow();
});

it('retains an honest older-shift result without claiming the source changed',()=>{expect(parseAbsenceCheck({state:'older'})).toEqual({state:'older'});});
