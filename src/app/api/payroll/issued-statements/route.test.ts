import {beforeEach,expect,it,rs} from '@rstest/core';
const state=rs.hoisted(()=>({session:true,module:true,role:'OWNER',upload:rs.fn(),download:rs.fn()}));
rs.mock('@/lib/auth/session',()=>({getSession:async()=>state.session?{role:state.role}:null,requireSessionMutationProof:async()=>({employee:{id:'fictional',role:state.role}})}));
rs.mock('@/lib/workspace-presentation/current.server',()=>({moduleEnabled:async()=>state.module}));
rs.mock('@/lib/payroll/issued-statements',()=>({uploadIssuedStatement:state.upload,issuedStatementDocument:state.download,listIssuedStatements:async()=>({statements:[]})}));
import {POST} from './route';
import {GET} from './[id]/route';
beforeEach(()=>{state.session=true;state.module=true;state.role='OWNER';state.upload.mockReset().mockResolvedValue({statement:{id:'fictional'}});state.download.mockReset().mockResolvedValue({bytes:Buffer.from('%PDF-fictional'),filename:'issued-statement.pdf',sha256:'a'.repeat(64)});});
it('downloads original PDFs as private attachments with no inline or active content policy',async()=>{
 const result=await GET(new Request('https://qa.example/api/payroll/issued-statements/fictional',{headers:{'sec-fetch-site':'none'}}),{params:Promise.resolve({id:'fictional'})});
 expect(result.status).toBe(200);expect(result.headers.get('content-disposition')).toBe('attachment; filename="issued-statement.pdf"');
 expect(result.headers.get('cache-control')).toContain('no-store');expect(result.headers.get('content-security-policy')).toContain("default-src 'none'");expect(result.headers.get('x-content-type-options')).toBe('nosniff');
});
it('rejects cross-site upload, oversized bodies, non-Owner and module-off requests before storage',async()=>{
 const req=(headers:Record<string,string>={})=>new Request('https://qa.example/api/payroll/issued-statements',{method:'POST',headers:{'x-nevora-payroll':'1','content-type':'application/json',origin:'https://qa.example',...headers},body:'{}'});
 expect((await POST(req({origin:'https://other.example'}))).status).toBe(403);
 expect((await POST(req({'content-length':String(4*1024*1024)}))).status).toBe(400);
 state.role='EMPLOYEE';expect((await POST(req())).status).toBe(403);
 state.role='OWNER';state.module=false;expect((await POST(req())).status).toBe(404);
 expect(state.upload).not.toHaveBeenCalled();
});
