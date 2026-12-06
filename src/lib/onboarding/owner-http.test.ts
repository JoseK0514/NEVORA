import{expect,it,rs}from'@rstest/core';
import type{SessionMutationProof}from'../shift-changes/types';
import{withOnboardingOwner,type OnboardingOwnerHttpDeps}from'./owner-http.server';
rs.mock('../workspace-routing/resolver.server',()=>({resolveWorkspaceBinding:async()=>({})}));
rs.mock('../workspace-routing/context.server',()=>({withWorkspaceBinding:async(_binding:unknown,work:()=>Promise<unknown>)=>work()}));
const origin='https://fictional.portal.example.invalid';
const request=()=>new Request(origin+'/api/onboarding/roster/preview',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
const proof=(role:'OWNER'|'MANAGER'|'LEAD'|'EMPLOYEE')=>({employee:{id:'fictional',role},sessionTokenHash:'a'.repeat(64)}) as SessionMutationProof;
const deps=(value:SessionMutationProof|null)=>({config:{},store:{},readProof:async()=>value}) as OnboardingOwnerHttpDeps;
it.each(['MANAGER','LEAD','EMPLOYEE'] as const)('rejects a live %s before invoking Owner setup or roster reads/writes',async role=>{
 const action=rs.fn(async()=>Response.json({state:'ready'}));
 const response=await withOnboardingOwner(request(),deps(proof(role)),true,action);
 expect(response.status).toBe(403);
 expect(await response.json()).toEqual({state:'unavailable',reasonCode:'ACCESS_DENIED'});
 expect(response.headers.get('cache-control')).toBe('no-store, private');
 expect(action).not.toHaveBeenCalled();
});
it('preserves authenticated Owner admission and unauthenticated rejection',async()=>{
 const action=rs.fn(async()=>Response.json({state:'ready'}));
 expect((await withOnboardingOwner(request(),deps(proof('OWNER')),true,action)).status).toBe(200);
 expect(action).toHaveBeenCalledTimes(1);
 expect((await withOnboardingOwner(request(),deps(null),true,action)).status).toBe(401);
 expect(action).toHaveBeenCalledTimes(1);
});
