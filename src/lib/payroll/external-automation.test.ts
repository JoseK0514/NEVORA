import {afterEach,beforeEach,expect,it,rs} from '@rstest/core';
import type {SqlExecutor,SqlStatement} from '../notifications/types';
import {schedulePayroll} from './schedule';
import {processJob,type ClaimedJob} from './worker';
import {newRun} from './service';
rs.mock('./documents',()=>({generatePdfs:async()=>[{statement:{text:'INSERT historical_document',values:[]}}]}));
beforeEach(()=>{rs.stubEnv('NEVORA_PAYROLL_ENABLED','true');rs.stubEnv('NODE_ENV','test');rs.stubEnv('NEVORA_PAYROLL_CALCULATION_MODE','external');});
afterEach(()=>{rs.unstubAllEnvs();});
const preferences={companyName:'Fictional',language:'en',currency:'USD',schedule:{frequency:'WEEKLY',anchorDate:'2020-01-06',paydayOffsetDays:2},rules:[],automation:{prepare:true,publish:true,reminders:true,reminderLeadDays:[1]},bankProfile:null};
it('external scheduling creates no new automatic work even with enabled legacy preferences',async()=>{
 const query=rs.fn(async()=>[{today:'2020-01-13',settings:{revision:1,effectiveFrom:'2020-01-01',preferences},history:[],approved:[],overflow:false}]),transaction=rs.fn(async()=>[]);
 expect(await schedulePayroll({query,transaction} as unknown as SqlExecutor)).toEqual({queued:0});expect(query).not.toHaveBeenCalled();expect(transaction).not.toHaveBeenCalled();
});
it('native-provisional opt-in preserves scheduled preparation',async()=>{
 rs.stubEnv('NEVORA_PAYROLL_CALCULATION_MODE','native_provisional');
 const transaction=rs.fn(async()=>[]),query=rs.fn(async()=>[{today:'2020-01-13',settings:{revision:1,effectiveFrom:'2020-01-01',preferences:{...preferences,automation:{...preferences.automation,reminders:false}}},history:[],approved:[],overflow:false}]);
 expect(await schedulePayroll({query,transaction} as unknown as SqlExecutor)).toEqual({queued:1});expect(transaction).toHaveBeenCalledTimes(1);
});
it.each([['external','PDF'],['external','PUBLISH'],['native_provisional','PDF'],['native_provisional','PUBLISH']] as const)('%s %s preserves historical work and the applicable followup policy',async (mode,kind)=>{
 rs.stubEnv('NEVORA_PAYROLL_CALCULATION_MODE',mode);
 const batches:SqlStatement[][]=[];
 const run={...newRun('11111111-1111-4111-8111-111111111111',{startDate:'2020-01-06',endDate:'2020-01-12'},'2020-01-14'),status:'APPROVED',approvedBy:'owner',rows:[]};
 const ex={query:async()=>[{payload:run,snapshot:{settings:{preferences}}}],transaction:async(statements:SqlStatement[])=>{batches.push(statements);return statements.map(()=>[]);}} as unknown as SqlExecutor;
 const job={id:'22222222-2222-4222-8222-222222222222',runId:run.id,kind,status:'RUNNING',attempts:1,error:null,workspace_id:'fictional',payload:{},lease_token:'33333333-3333-4333-8333-333333333333',business_key:'historical'} as ClaimedJob;
 await processJob(job,ex);
 const sql=batches.flat();expect(sql.some(s=>s.text.includes(kind==='PDF'?'INSERT historical_document':'INSERT INTO payroll_publications'))).toBe(true);
 const followups=sql.filter(s=>s.text.includes('INSERT INTO payroll_jobs'));
 if(mode==='external')expect(followups).toEqual([]);else{expect(followups).toHaveLength(1);expect(followups[0].values).toContain(kind==='PDF'?'PUBLISH':'REMINDER');}
});
