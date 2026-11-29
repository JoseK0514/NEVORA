import {expect,it,rs} from '@rstest/core';
rs.mock('server-only',()=>({}));
import {readEmployeeExchange} from './employee-exchange.server';
import type {SessionMutationProof} from '../shift-changes/types';
import type {SqlExecutor} from '../notifications/types';
const proof={employee:{id:'self',role:'EMPLOYEE'},sessionTokenHash:'a'.repeat(64)} as SessionMutationProof;
it('rejects management, forged proof and invalid selection before any private query',async()=>{
 const db={query:rs.fn(),transaction:rs.fn()} as unknown as SqlExecutor;
 for(const [candidate,selection] of [[{...proof,employee:{...proof.employee,role:'OWNER'}},null],[{...proof,sessionTokenHash:'fake'},null],[proof,'../foreign']] as const)
  expect(await readEmployeeExchange(candidate as SessionMutationProof,db,selection)).toEqual({state:'unavailable',reason:'access_denied'});
 expect(db.query).not.toHaveBeenCalled();expect(db.transaction).not.toHaveBeenCalled();
});

it('rejects invalid archive selectors before reading or treating them as recent activity',async()=>{
 const db={query:rs.fn(),transaction:rs.fn()} as unknown as SqlExecutor;
 for(const month of ['','2025-00','2025-13','2025-1','2025-01-01']) {
  expect(await readEmployeeExchange(proof,db,null,month)).toEqual({state:'unavailable',reason:'access_denied'});
 }
 expect(await readEmployeeExchange(proof,db,'selected','2025-01')).toEqual({state:'unavailable',reason:'access_denied'});
 expect(db.query).not.toHaveBeenCalled();expect(db.transaction).not.toHaveBeenCalled();
});
