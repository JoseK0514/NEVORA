import { randomUUID } from 'node:crypto';
import {beforeEach,expect,it,rs} from '@rstest/core';
const m=rs.hoisted(()=>({bearer:rs.fn(),undo:rs.fn()}));
rs.mock('@/lib/auth/session',()=>({readSessionForBearer:m.bearer}));
rs.mock('@/lib/data/schedule-generation-undo',()=>({undoWeekGeneration:m.undo}));
import {POST} from './route';
import {GenerationConflictError,GenerationScopeError} from '@/lib/data/generation-guards';
const proof={sessionTokenHash:'a'.repeat(64),employee:{id:'owner',role:'OWNER'}};
const token=randomUUID();
const send=(body:unknown={undoToken:token})=>POST(new Request('https://nevora.example/api/mobile/v1/owner/schedule/weeks/2030-10-07/generate/undo',{method:'POST',headers:{authorization:`Bearer ${'A'.repeat(43)}`,'content-type':'application/json'},body:JSON.stringify(body)}),{params:Promise.resolve({weekStart:'2030-10-07'})});
beforeEach(()=>{rs.clearAllMocks();m.bearer.mockResolvedValue(proof);m.undo.mockResolvedValue(undefined);});
it('binds undo to authenticated proof and the path week, with only the opaque token accepted',async()=>{
 expect((await send()).status).toBe(200);
 expect(m.undo).toHaveBeenCalledWith({proof,weekStart:'2030-10-07',undoToken:token});
 for(const value of [{undoToken:'-'.repeat(36)},{undoToken:token,actorId:'other'},{undoToken:token,weekStart:'2030-10-14'}])expect((await send(value)).status).toBe(400);
 expect(m.undo).toHaveBeenCalledTimes(1);
});
it('preserves changed, scoped refusal, and uncertain outcomes for safe receipt retry',async()=>{
 m.undo.mockRejectedValue(new GenerationConflictError());expect((await send()).status).toBe(409);
 m.undo.mockRejectedValue(new GenerationScopeError());expect((await send()).status).toBe(400);
 m.undo.mockRejectedValue(new Error('dropped reply'));const response=await send();expect(response.status).toBe(202);expect(await response.json()).toMatchObject({state:'unknown'});
});
