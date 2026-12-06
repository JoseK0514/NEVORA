import {randomUUID} from 'node:crypto';
import {expect,it,rs} from '@rstest/core';
import {createDisposableFoundationDatabase} from './local-postgres';
import {readCompanyPolicyHistory,saveCompanyPolicy} from '@/lib/business-improvements/company-policies/service';
import type {SessionMutationProof} from '@/lib/shift-changes/types';
rs.mock('server-only',()=>({}));

it('preserves private policy fields through alert edits, retries and stale concurrent saves',async()=>{
  const db=await createDisposableFoundationDatabase({mode:'current-runtime'});
  const owner={employee:{id:'owner',role:'OWNER'},sessionTokenHash:'a'.repeat(64)} as SessionMutationProof;
  try {
    await db.executor.query({text:"INSERT INTO employees(id,first_name,last_name,phone,role,primary_location_id) VALUES('owner','Fictional','Owner','5550000001','OWNER','loc-1'); INSERT INTO employee_sessions(token_hash,employee_id,expires_at) VALUES(repeat('a',64),'owner',clock_timestamp()+interval '1 day')",values:[]});
    const rule={thresholdMinutes:7,comparison:'GT',effectiveFrom:'2030-10-01T00:00:00Z'};
    const labor={rates:null,budgets:[],calculationMethod:{id:'private-method',revision:1}};
    const initial={operationId:randomUUID(),locationId:'loc-1',expectedRevision:0,settings:{version:1,labor,attendance:{lateness:rule}}};
    await saveCompanyPolicy(owner,initial,db.executor);
    const hidden=await readCompanyPolicyHistory(owner,db.executor,false);
    expect(JSON.stringify(hidden)).not.toMatch(/private-method|budgets|labor.rates/);
    const alert={operationId:randomUUID(),expectedRevision:1,locationId:'loc-1',settings:{version:1,attendance:{lateness:null}}};
    const result=await saveCompanyPolicy(owner,alert,db.executor,true);
    const replacement={operationId:randomUUID(),expectedRevision:2,locationId:'loc-1',settings:{version:1,labor:{...labor,rates:[]}}};
    await saveCompanyPolicy(owner,replacement,db.executor);
    expect(await saveCompanyPolicy(owner,alert,db.executor,true)).toEqual(result);
    await expect(saveCompanyPolicy(owner,{...alert,operationId:randomUUID()},db.executor,true)).rejects.toThrow(/conflict/i);
    await expect(saveCompanyPolicy(owner,{...replacement,operationId:randomUUID(),expectedRevision:3},db.executor,true)).rejects.toThrow(/private policy/i);
    const history=await readCompanyPolicyHistory(owner,db.executor);
    const rows=history.revisions.filter(row=>row.locationId==='loc-1');
    expect(rows).toHaveLength(3);
    expect(rows.find(row=>row.revision===2)).toMatchObject({state:'valid',settings:{version:1,attendance:{lateness:null},labor}});
    expect(rows.find(row=>row.revision===3)).toMatchObject({settings:replacement.settings});
    // A legacy revision has a bad alert but a new, valid private input.
    const newestPrivate={...labor,calculationMethod:{id:'newer-private-method',revision:4}};
    const invalid={version:1,labor:newestPrivate,attendance:{lateness:{...rule,comparison:['GT']}}};
    await db.executor.query({text:"INSERT INTO nevora_company_policy_revisions(operation_id,workspace_id,location_id,revision,actor_employee_id,command_hash,previous_settings,settings,changed_keys) VALUES($1,'workspace-fuel','loc-1',4,'owner',repeat('c',64),$2::jsonb,$3::jsonb,'[]')",values:[randomUUID(),JSON.stringify(replacement.settings),JSON.stringify(invalid)]});
    const repair={...alert,operationId:randomUUID(),expectedRevision:4};
    await saveCompanyPolicy(owner,repair,db.executor,true);
    const repaired=await readCompanyPolicyHistory(owner,db.executor);
    expect(repaired.revisions.find(row=>row.revision===5)).toMatchObject({settings:{...repair.settings,labor:newestPrivate}});
  } finally {await db.dispose();}
});
