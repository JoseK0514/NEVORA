import {it,expect} from '@rstest/core';
import {parseCurrentTimecards} from './client';
import {parseTimecardsResponse,parseTimecardHistoryPage,parseTimecardHistoryRequest} from './read-model';
const period={startDate:'2026-09-21',endDate:'2026-09-27'};
const source={...period,employeeId:'E1',employeeName:'Fictional Member',timeZone:'America/Puerto_Rico',pendingCorrections:0,entries:[],corrections:[]};
const event=(revision:number)=>({operationId:`123e4567-e89b-42d3-a456-${String(revision).padStart(12,'0')}`,revision,action:'APPROVE',occurredAt:'2026-09-29T12:00:00Z',actorName:'Fictional Owner',note:null,sourceHash:'a'.repeat(32),snapshot:source});
const card=(revision:number)=>({source,sourceHash:'a'.repeat(32),state:'APPROVED',revision,history:Array.from({length:revision},(_,i)=>event(revision-i))});
const response=(cards:unknown[])=>({state:'ready',observedAt:'2026-09-29T12:00:00Z',validForMs:45000,cards});
it('accepts the legacy complete transport through 100 without treating a truncated chain as complete',()=>{
  expect(parseCurrentTimecards(response([card(100)]),period).cards[0].history).toHaveLength(100);
  expect(()=>parseTimecardsResponse(response([card(101)]),period)).toThrow();
  expect(()=>parseTimecardsResponse(response([{...card(101),history:card(101).history.slice(0,100)}]),period)).toThrow();
});
it('accepts a bounded revision-101 chain only with exact continuation metadata',()=>{
  const current={...card(101),history:card(101).history.slice(0,100),historyPaging:{total:101,nextBeforeRevision:2}};
  expect(parseCurrentTimecards(response([current]),period).cards[0].historyPaging?.total).toBe(101);
  for(const historyPaging of [{total:100,nextBeforeRevision:2},{total:101,nextBeforeRevision:null},{total:101,nextBeforeRevision:1}])
    expect(()=>parseCurrentTimecards(response([{...current,historyPaging}]),period)).toThrow();
  expect(()=>parseCurrentTimecards(response([{...current,history:current.history.slice(1)}]),period)).toThrow();
  expect(()=>parseCurrentTimecards(response([{...current,history:[...current.history.slice(0,-1),event(1)]}]),period)).toThrow();
});
it('rejects incorrect page identity, anchor, cursor, skipped revision and empty premature completion',()=>{
  const request={...period,employeeId:'E1',revision:101,beforeRevision:2};
  const page={...request,history:[event(1)],nextBeforeRevision:null};
  expect(parseTimecardHistoryPage(page,request).history[0].revision).toBe(1);
  for(const value of [{...page,employeeId:'E2'},{...page,revision:102},{...page,beforeRevision:3},
    {...page,history:[]},{...page,history:[event(2)]},{...page,nextBeforeRevision:1},
    {...page,history:[{...event(1),snapshot:{...source,employeeId:'E2'}}]}])expect(()=>parseTimecardHistoryPage(value,request)).toThrow();
  for(const beforeRevision of [0,1,103,2.5,'2'])expect(()=>parseTimecardHistoryRequest({...request,beforeRevision})).toThrow();
});
it('keeps the existing company-card transport bound',()=>{
  expect(()=>parseTimecardsResponse(response(Array.from({length:301},(_,i)=>({...card(0),source:{...source,employeeId:`E${i}`}}))),period)).toThrow();
});
