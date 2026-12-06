import {it,expect} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {AbsenceRecord,TimecardAbsenceDecision} from './timecard-absence-decision';
import {TimecardShiftReview} from './timecard-shift-review';
import {projectTimecard} from '@/lib/timecards/project';
const period={startDate:'2026-09-21',endDate:'2026-09-27'};
const detail={readOnly:true,startAt:'2026-09-22T12:00:00Z',endAt:'2026-09-22T20:00:00Z',timeZone:'America/Puerto_Rico',
  notice:'RECEIVED' as const,noticeAt:'2026-09-22T11:00:00Z',reason:'Called before the first shift.',leave:[]};
const shift={assignmentId:'shift-1',locationId:'loc-1',date:'2026-09-22',status:'DID_NOT_WORK' as const,
  attendance:{operationId:'123e4567-e89b-42d3-a456-426614174001',startAt:detail.startAt,endAt:detail.endAt,noNotice:false,conflict:null,leaveType:null}};
it.each(['en','es'] as const)('shows finalized %s absence as a record, without edit/undo/link/form controls',lang=>{
  const record=renderToStaticMarkup(<AbsenceRecord detail={detail} lang={lang}/>);
  expect(record).toContain(detail.reason);expect(record).toContain('<time');
  expect(record).toContain(lang==='en'?'They gave notice':'Sí, avisó');
  expect(record).not.toMatch(/<input|<select|<form|<button/);
  const html=renderToStaticMarkup(<TimecardAbsenceDecision actorId="owner" selection={{...period,employeeId:'E1',assignmentId:'shift-1',locationId:'loc-1'}} shift={shift}
    expectedRevision={2} expectedSourceHash={'a'.repeat(32)} lang={lang} disabled readOnly onClose={()=>{}} onRefresh={async()=>{}} onSaved={async()=>{}}/>);
  expect(html).toContain(lang==='en'?'View absence':'Ver ausencia');
  expect(html).not.toMatch(/<input|<select|<form|type="submit"/);
});
it.each(['en','es'] as const)('exposes finalized %s records only to the non-self Owner and distinguishes same-day shifts',lang=>{
  const source={...period,employeeId:'E1',employeeName:'Fictional Member',timeZone:'America/Puerto_Rico',pendingCorrections:0,entries:[],corrections:[],
    resolvedShiftOutcomes:[shift,{...shift,assignmentId:'shift-2',attendance:{...shift.attendance,operationId:'123e4567-e89b-42d3-a456-426614174002',startAt:'2026-09-22T21:00:00Z',endAt:'2026-09-22T22:00:00Z'}}]};
  const card=projectTimecard(source,'2026-09-29T12:00:00Z');
  const props={card,actorId:'owner',locations:[{id:'loc-1',name:'North'}],locked:false,finalized:true,viewerIsOwner:true,revision:2,sourceHash:'a'.repeat(32),onRefresh:async()=>{},lang};
  const html=renderToStaticMarkup(<TimecardShiftReview {...props}/>);
  const label=lang==='en'?'View absence':'Ver ausencia';
  expect(html.split(label)).toHaveLength(3);
  expect(html).toContain('8:00');expect(html).toContain('5:00');
  expect(renderToStaticMarkup(<TimecardShiftReview {...props} viewerIsOwner={false}/>)).not.toContain(label);
  expect(renderToStaticMarkup(<TimecardShiftReview {...props} actorId="E1"/>)).not.toContain(label);
  expect(html).not.toContain(detail.reason);
});
