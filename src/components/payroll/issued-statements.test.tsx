import {expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {IssuedStatements} from './issued-statements';
import {PortalLangProvider} from '@/lib/i18n/portal-lang';
rs.mock('next/navigation',()=>({usePathname:()=>'/app/my-pay',useRouter:()=>({refresh(){}})}));
rs.mock('./use-payroll',()=>({usePayrollResource:()=>({loading:false,error:'',data:{statements:[{id:'11111111-1111-4111-8111-111111111111',employeeId:'fictional',issuer:'Fictional provider',reference:'F-001',startDate:'2026-10-05',endDate:'2026-10-11',payday:'2026-10-16'}]},reload:async()=>{}})}));
it.each(['en','es'] as const)('renders original issued downloads separately from upload controls in %s',lang=>{
 const employee=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="fictional"/></PortalLangProvider>);
 expect(employee).toContain('Fictional provider');expect(employee).toContain('href="/api/payroll/issued-statements/11111111-1111-4111-8111-111111111111" download=""');
 expect(employee).not.toContain('type="file"');
 const owner=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[{id:'fictional',name:'Fictional Employee'}]}/></PortalLangProvider>);
 expect(owner).toContain('Fictional Employee');expect(owner).toContain('type="file"');expect(owner).toContain('type="checkbox" required=""');
});
it('keeps history readable and offers Team when there is nobody to receive a statement',()=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang="en"><IssuedStatements actorId="owner" employees={[]}/></PortalLangProvider>);
 expect(html).not.toContain('type="file"');expect(html).toContain('href="/app/employees"');expect(html).toContain('Fictional provider');
});

it('keeps previous statements visible when recipients cannot be loaded',()=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang="en"><IssuedStatements actorId="owner" employees={[]} directoryUnavailable/></PortalLangProvider>);
 expect(html).toContain('The employee list could not be loaded.');
 expect(html).not.toContain('Add an employee in Team');
 expect(html).toContain('Fictional provider');
});

it.each(['en','es'] as const)('allows sharing without issuer or reference in %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[{id:'fictional',name:'Fictional Employee'}]}/></PortalLangProvider>);
 for(const field of ['issuer','reference']){const input=html.match(new RegExp('<input[^>]*name="'+field+'"[^>]*>'))?.[0];expect(input).toBeTruthy();expect(input).not.toContain('required');}
 expect(html).not.toMatch(/Provider reference|Referencia del proveedor|ask your provider|pide un PDF estático a tu proveedor/);
});

it.each(['en','es'] as const)('keeps the upload short and puts optional document details after the PDF in %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[{id:'fictional',name:'Fictional Employee'}]}/></PortalLangProvider>);
 const optional=html.match(/<details[^>]*>[\s\S]*?<\/details>/)?.[0];
 expect(optional).toBeDefined();
 expect(optional).toContain('name="issuer"');
 expect(optional).toContain('name="reference"');
 expect(optional).not.toMatch(/name="(?:pdf|startDate|endDate|payday|confirmed)"/);
 expect(html.indexOf('name="pdf"')).toBeLessThan(html.indexOf('<details'));
 expect(html).not.toContain(lang==='en'?'Up to 100 statements per page.':'Hasta 100 comprobantes por página.');
});
