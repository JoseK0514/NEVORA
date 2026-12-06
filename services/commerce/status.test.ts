import {afterEach,expect,it,rs} from '@rstest/core';
import {Pool} from 'pg';
import {createCommerce} from './service';
import {CommerceStore,type Business} from './store';
import {businessAccess} from './access';
import {seal} from './security';
const id='11111111-1111-4111-8111-111111111111',key=Buffer.alloc(32,7),secret='a'.repeat(43);
const pools:Pool[]=[];
afterEach(async()=>{rs.unstubAllGlobals();rs.restoreAllMocks();await Promise.all(pools.splice(0).map(p=>p.end()));});
async function status(timeZone:unknown,origin='https://www.thevelani.com'){
 const business:Business={id,state:'ready',slotId:id,email:'owner@example.invalid',profile:{email:'owner@example.invalid',timeZone:'Pacific/Honolulu'},planKey:'small',trialStart:null,trialEnd:Date.now()+10000,paidThrough:null,pastDueSince:null,subscriptionStatus:null,customerId:null,subscriptionId:null,employeeCount:7,enrollmentSource:'onboarding',incarnation:'1',origin:'https://company.example.test'};
 const pool=new Pool({connectionString:'postgresql://fictional@127.0.0.1:1/catalog'});pools.push(pool);
 const store=new CommerceStore(pool,key,'onboarding');
 rs.spyOn(store,'session').mockResolvedValue(id);rs.spyOn(store,'tokenOwner').mockResolvedValue(null);rs.spyOn(store,'business').mockResolvedValue(business);
 rs.spyOn(pool,'query').mockImplementation(async()=>({command:'SELECT',oid:0,fields:[],rowCount:1,rows:[{id,origin:'https://company.example.test',instance_secret:seal(secret,key,'instance:'+id)}]}));
 rs.stubGlobal('fetch',async()=>Response.json({businessId:id,installationId:id,employeeCount:7,...(timeZone===undefined?{}:{timeZone})}));
 const app=createCommerce({store,origin:'https://billing.example.test',allowedOrigins:['https://www.thevelani.com'],provisioningMode:'onboarding'});
 return app(new Request('https://billing.example.test/v1/status',{headers:{origin,authorization:'Bearer fictional'}}),'127.0.0.1');
}
it('returns the current workplace time zone rather than a stale signup profile',async()=>{
 const response=await status('America/New_York');expect(response.status).toBe(200);expect(await response.json()).toMatchObject({timeZone:'America/New_York',activeEmployees:7});
});
it('returns null when an older company does not yet publish its time zone',async()=>{
 expect(await (await status(undefined)).json()).toMatchObject({timeZone:null});
});
it.each(['Not/AZone',42,'a'.repeat(101)])('fails closed for a malformed company time zone: %s',async zone=>{
 expect((await status(zone)).status).toBe(503);
});
it('denies an unapproved browser origin before returning billing facts',async()=>{
 expect((await status('America/New_York','https://foreign.invalid')).status).toBe(403);
});

it.each([0,30,31,50,51])('projects active headcount without inventing a plan or deleting people: %s',async count=>{
 const pool=new Pool({connectionString:'postgresql://fictional@127.0.0.1:1/catalog'});pools.push(pool);
 const store=new CommerceStore(pool,key),business:Business={id,state:'ready',email:'owner@example.invalid',profile:{email:'owner@example.invalid'},planKey:'small',trialStart:null,trialEnd:Date.now()+60000,paidThrough:null,pastDueSince:null,subscriptionStatus:null,customerId:null,subscriptionId:null,employeeCount:count,enrollmentSource:'onboarding',incarnation:'1',slotId:id,origin:'https://company.example.test'};
 for(const plan of ['small','team'] as const){
  const limit=plan==='small'?30:50;
  const result=await businessAccess(store,{...business,planKey:plan},Date.now(),async()=>count);
  expect(result).toMatchObject({plan,employeeLimit:limit,activeEmployees:count,operational:count<=limit,billing:true,export:true,reason:count>limit?'employee_limit_exceeded':null});
 }
});

// The 30-day trial needs no card and covers up to 50 active employees (the Owner isn't counted). On day 31 the company
// pauses with `trial_ended` and the Owner chooses Small (up to 30) or Team (up to 50); nothing is charged on its own.
it.each([[50,true,null],[51,false,'employee_limit_exceeded']] as const)('covers %s people in the trial: open %s',async(count,open,reason)=>{
 const pool=new Pool({connectionString:'postgresql://fictional@127.0.0.1:1/catalog'});pools.push(pool);
 const store=new CommerceStore(pool,key),now=Date.parse('2026-12-06T12:00:00Z'),trialEnd=now+86400000;
 const trial:Business={id,state:'ready',email:'owner@example.invalid',profile:{email:'owner@example.invalid'},planKey:null,trialStart:trialEnd-30*86400000,trialEnd,paidThrough:null,pastDueSince:null,subscriptionStatus:null,customerId:null,subscriptionId:null,employeeCount:1,enrollmentSource:'onboarding',incarnation:'1',slotId:id,origin:'https://company.example.test'};
 expect(await businessAccess(store,trial,now,async()=>count)).toMatchObject({state:open?'trial':'restricted',plan:null,employeeLimit:50,activeEmployees:count,operational:open,billing:true,reason});
});
it('pauses on day 31 with trial_ended and offers a plan, still counting up to 50',async()=>{
 const pool=new Pool({connectionString:'postgresql://fictional@127.0.0.1:1/catalog'});pools.push(pool);
 const store=new CommerceStore(pool,key),trialStart=Date.parse('2026-11-06T12:00:00Z'),trialEnd=trialStart+30*86400000;
 const trial:Business={id,state:'ready',email:'owner@example.invalid',profile:{email:'owner@example.invalid'},planKey:null,trialStart,trialEnd,paidThrough:null,pastDueSince:null,subscriptionStatus:null,customerId:null,subscriptionId:null,employeeCount:1,enrollmentSource:'onboarding',incarnation:'1',slotId:id,origin:'https://company.example.test'};
 // The last moment of day 30, then the first of day 31.
 expect(await businessAccess(store,trial,trialEnd-1,async()=>12)).toMatchObject({state:'trial',operational:true,reason:null,employeeLimit:50});
 expect(await businessAccess(store,trial,trialEnd,async()=>12)).toMatchObject({state:'restricted',operational:false,reason:'trial_ended',employeeLimit:50,billing:true,export:true});
 // 51 on day 31 still reads as a quote, not a plan the Owner can buy.
 expect(await businessAccess(store,trial,trialEnd,async()=>51)).toMatchObject({state:'restricted',reason:'employee_limit_exceeded'});
});
