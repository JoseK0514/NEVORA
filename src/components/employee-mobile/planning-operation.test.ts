import {it,expect} from '@rstest/core';
import {PlanningOperation} from './planning-operation';
import type {PlanningCommand,PlanningResult} from '@/lib/employee-planning';
const fixture=():Extract<PlanningCommand,{kind:'availability'}>=>({kind:'availability',selection:'2026-11-02',basis:'a'.repeat(32),windows:[{dayOfWeek:1,startTime:'09:00',endTime:'17:00'}],changedDays:[1],confirmEmpty:false});
const result=(state:PlanningResult['state']):PlanningResult=>({state,requestId:null});
it('keeps an immutable original and reconciles before a missing-only resend',async()=>{const c=fixture(),op=new PlanningOperation();await op.submit(c,async()=>{throw Error('lost');},()=>true);c.windows[0].startTime='08:00';let sends=0;await op.retry(async original=>{expect(original.kind==='availability'&&original.windows[0].startTime).toBe('09:00');return result('conflict');},async()=>{sends++;return result('complete');},()=>true);expect(sends).toBe(0);expect(op.result?.state).toBe('conflict');});
it('resends only original command after verified absence and fresh admission',async()=>{const c=fixture(),op=new PlanningOperation();let original:PlanningCommand|undefined;await op.submit(c,async input=>{original=input;throw Error('lost');},()=>true);await op.retry(async()=>result('missing'),async input=>{expect(input).toEqual(original);return result('complete');},()=>true);expect(op.result?.state).toBe('complete');});
it('does not resend when readback fails or permission disappears during readback',async()=>{for(const readback of ['unknown','missing'] as const){const c=fixture(),op=new PlanningOperation();await op.submit(c,async()=>{throw Error('lost');},()=>true);let allowed=true,sends=0;await op.retry(async()=>{allowed=false;return result(readback);},async()=>{sends++;return result('complete');},()=>allowed);expect(sends).toBe(0);expect(op.uncertain).toBe(true);}});
it('blocks parallel submissions and new intents while an outcome is unknown',async()=>{const c=fixture(),op=new PlanningOperation();let resolve!:(v:PlanningResult)=>void,sends=0;const pending=op.submit(c,()=>{sends++;return new Promise(r=>resolve=r);},()=>true);await op.submit(c,async()=>{sends++;return result('complete');},()=>true);resolve(result('unknown'));await pending;await op.submit(c,async()=>{sends++;return result('complete');},()=>true);expect(sends).toBe(1);});
it('refuses a completed result bound to a different request identity',async()=>{const op=new PlanningOperation();await op.submit({kind:'request',requestId:'c3849d11-f86e-4f08-8b90-84a8e2053290',startDate:'2026-11-02',endDate:'2026-11-02',startTime:null,endTime:null,note:''},async()=>({state:'complete',requestId:'af461b29-c4ca-4130-936a-3206ea617ddb'}),()=>true);expect(op.result?.state).toBe('unknown');expect(op.uncertain).toBe(true);});

it('checks a restored request without sending and only permits a confirmed-missing request to reuse its ID',async()=>{
 const id='c3849d11-f86e-4f08-8b90-84a8e2053290',other='af461b29-c4ca-4130-936a-3206ea617ddb';
 const command={kind:'request' as const,requestId:id,startDate:'2026-11-02',endDate:'2026-11-02',startTime:null,endTime:null,note:''};
 const operation=new PlanningOperation(),allowed=()=>true;
 const sent:string[]=[];
 const send=async(c:PlanningCommand):Promise<PlanningResult>=>{if(c.kind==='request')sent.push(c.requestId);return {state:'complete',requestId:id};};
 operation.restoreRequest(id);
 await operation.submit(command,send,allowed);
 expect(sent).toEqual([]);
 await operation.checkRestoredRequest(async()=>({state:'complete',requestId:other}),allowed);
 expect(operation.uncertain).toBe(true);
 await operation.checkRestoredRequest(async requestId=>({state:'missing',requestId}),allowed);
 await operation.submit({...command,requestId:other},send,allowed);
 expect(sent).toEqual([]);
 await operation.submit(command,send,allowed);
 expect(sent).toEqual([id]);
 expect(operation.result).toEqual({state:'complete',requestId:id});
});
