import {beforeEach,expect,it,rs} from '@rstest/core';
const m=rs.hoisted(()=>({bearer:rs.fn(),generate:rs.fn(),workspace:rs.fn()}));
rs.mock('@/lib/auth/session',()=>({readSessionForBearer:m.bearer}));
rs.mock('@/lib/data/schedule-generation',()=>({generateWeekDraft:m.generate}));
rs.mock('@/lib/data/workspaces',()=>({getWorkspace:m.workspace}));
import {POST} from './route';
import {GenerationTargetNotDraftError,GenerationConflictError} from '@/lib/data/generation-guards';
const proof={sessionTokenHash:'a'.repeat(64),employee:{id:'owner',role:'OWNER'}};
const send=()=>POST(new Request('https://nevora.example/api/mobile/v1/owner/schedule/weeks/2030-10-07/generate',{method:'POST',headers:{authorization:`Bearer ${'A'.repeat(43)}`,'content-type':'application/json'},body:JSON.stringify({mode:'BUILD_WEEK',scope:'ALL'})}),{params:Promise.resolve({weekStart:'2030-10-07'})});
beforeEach(()=>{rs.clearAllMocks();m.bearer.mockResolvedValue(proof);m.workspace.mockResolvedValue({id:'company'});});
it('returns the published-location refusal rather than swallowing its subclass as invalid',async()=>{
 m.generate.mockRejectedValue(new GenerationTargetNotDraftError(['North']));
 const response=await send();expect(response.status).toBe(422);expect(await response.json()).toMatchObject({state:'refused',reason:'TARGET_NOT_DRAFT',locations:['North']});
});
it('separates known rollback conflict from an uncertain connection failure',async()=>{
 m.generate.mockRejectedValue(new GenerationConflictError());expect((await send()).status).toBe(409);
 m.generate.mockRejectedValue(Object.assign(new Error('lost'),{code:'ECONNRESET'}));expect((await send()).status).toBe(202);
});
