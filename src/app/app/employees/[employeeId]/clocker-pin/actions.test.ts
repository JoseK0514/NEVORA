import { beforeEach, expect, it, rs } from '@rstest/core';
const m=rs.hoisted(()=>({proof:rs.fn(),headers:rs.fn(),save:rs.fn(),key:rs.fn()}));
rs.mock('server-only',()=>({}));
rs.mock('next/headers',()=>({headers:m.headers}));
rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:m.proof}));
rs.mock('@/lib/clocker/pin-crypto.server',()=>({readPinKey:m.key}));
rs.mock('@/lib/clocker/pins.server',()=>({setEmployeeClockerPin:m.save,ClockerPinError:class extends Error{constructor(public code:string){super('Safe PIN error');}}}));
import { saveClockerPinAction } from './actions';
const form=(overrides:Record<string,string|undefined>={})=>{const data=new FormData();for(const [k,v] of Object.entries({employeeId:'worker',pin:'0473',confirmPin:'0473',expectedVersion:'0',operationId:'11111111-1111-4111-8111-111111111111',...overrides})){if(v!==undefined)data.set(k,v);}return data;};
beforeEach(()=>{
 rs.clearAllMocks();m.proof.mockResolvedValue({employee:{id:'actor',role:'OWNER'},sessionTokenHash:'a'.repeat(64)});
 m.headers.mockResolvedValue(new Headers({host:'localhost:3000',origin:'http://localhost:3000'}));
 m.key.mockReturnValue(Buffer.alloc(32,1));m.save.mockResolvedValue({employeeId:'worker',configured:true,version:1});
});
it('uses the authenticated actor, preserves a leading-zero PIN, and returns metadata only',async()=>{
 const result=await saveClockerPinAction(form());expect(result).toEqual({ok:true,version:1});
 expect(m.save).toHaveBeenCalledWith({employeeId:'actor',sessionTokenHash:'a'.repeat(64)},{employeeId:'worker',pin:'0473',expectedVersion:0,operationId:'11111111-1111-4111-8111-111111111111'},Buffer.alloc(32,1));
 expect(JSON.stringify(result)).not.toContain('0473');
});
it.each(['MANAGER','EMPLOYEE','LEAD'])('rejects %s management',async role=>{
 m.proof.mockResolvedValue({employee:{id:'actor',role},sessionTokenHash:'a'.repeat(64)});
 expect(await saveClockerPinAction(form())).toMatchObject({ok:false});expect(m.save).not.toHaveBeenCalled();
});
it.each([{pin:'123'}, {pin:'0123\n'}, {confirmPin:'9999'}, {expectedVersion:'-1'}, {expectedVersion:'1e0'}, {actorId:'forged'}, {operationId:'not-a-reference'}, {operationId:undefined}])('rejects malformed or forged data',async extra=>{
 expect(await saveClockerPinAction(form(extra))).toMatchObject({ok:false});expect(m.save).not.toHaveBeenCalled();
});
it.each(['0000','1111','1234','0123','9876'])('refuses the guessable PIN %s before anything is saved',async pin=>{
 expect(await saveClockerPinAction(form({pin,confirmPin:pin}))).toEqual({ok:false,error:'That PIN is easy to guess. Choose 4 digits that don’t repeat or run in order.'});expect(m.save).not.toHaveBeenCalled();
});
it('rejects duplicate fields and cross-origin submission',async()=>{
 const data=form();data.append('pin','0473');expect(await saveClockerPinAction(data)).toMatchObject({ok:false});
 m.headers.mockResolvedValue(new Headers({host:'localhost:3000',origin:'https://evil.invalid'}));
 expect(await saveClockerPinAction(form())).toMatchObject({ok:false});expect(m.save).not.toHaveBeenCalled();
});
it('does not echo unknown SQL/secret errors after an ambiguous save',async()=>{
 m.save.mockRejectedValue(new Error('SQL pin=0123 pepper=SECRET'));
 const result=await saveClockerPinAction(form());expect(result).toMatchObject({ok:false,refresh:true});
 expect(JSON.stringify(result)).not.toMatch(/0123|SECRET|SQL/);
});
