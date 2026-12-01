import {readFileSync} from 'node:fs';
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
 const owner=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[{id:'fictional',name:'Fictional Employee',locationName:'Condado'}]}/></PortalLangProvider>);
 expect(owner).toContain('Fictional Employee');expect(owner).toContain('type="file"');expect(owner).toContain('type="checkbox" required=""');
});
it('keeps history readable and offers Team when there is nobody to receive a statement',()=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang="en"><IssuedStatements actorId="owner" employees={[]}/></PortalLangProvider>);
 expect(html).not.toContain('type="file"');expect(html).toContain('href="/app/employees"');expect(html).toContain('Fictional provider');
});

it.each(['en','es'] as const)('distinguishes statement recipients with the same name in %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[
  {id:'QA-24',name:'Álex Rivera',locationName:'Condado'},
  {id:'QA-96',name:'Álex Rivera',locationName:'San Juan'},
 ]}/></PortalLangProvider>);
 expect(html).toContain('>Álex Rivera · Condado · ID QA-24</option>');
 expect(html).toContain('>Álex Rivera · San Juan · ID QA-96</option>');
});

it('keeps previous statements visible when recipients cannot be loaded',()=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang="en"><IssuedStatements actorId="owner" employees={[]} directoryUnavailable/></PortalLangProvider>);
 expect(html).toContain('The employee list could not be loaded.');
 expect(html).not.toContain('Add an employee in Team');
 expect(html).toContain('Fictional provider');
});

it.each(['en','es'] as const)('allows sharing without issuer or reference in %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[{id:'fictional',name:'Fictional Employee',locationName:'Condado'}]}/></PortalLangProvider>);
 for(const field of ['issuer','reference']){const input=html.match(new RegExp('<input[^>]*name="'+field+'"[^>]*>'))?.[0];expect(input).toBeTruthy();expect(input).not.toContain('required');}
 expect(html).not.toMatch(/Provider reference|Referencia del proveedor|ask your provider|pide un PDF estático a tu proveedor/);
});

it.each(['en','es'] as const)('keeps the upload short and puts optional document details after the PDF in %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[{id:'fictional',name:'Fictional Employee',locationName:'Condado'}]}/></PortalLangProvider>);
 const optional=html.match(/<details[^>]*>[\s\S]*?<\/details>/)?.[0];
 expect(optional).toBeDefined();
 expect(optional).toContain('name="issuer"');
 expect(optional).toContain('name="reference"');
 expect(optional).not.toMatch(/name="(?:pdf|startDate|endDate|payday|confirmed)"/);
 expect(html.indexOf('name="pdf"')).toBeLessThan(html.indexOf('<details'));
 expect(html).not.toContain(lang==='en'?'Up to 100 statements per page.':'Hasta 100 comprobantes por página.');
});

it('loads the scoped pay form styles on a direct issued-statement visit',()=>{
 const source=readFileSync(new URL('./issued-statements.tsx',import.meta.url),'utf8');
 expect(source).toContain("import './payroll-corp.css';");
});

it.each([
 ['Ask the person who issued it for a static PDF saved as PDF 1.4', 'Your entries are still here.'],
 ['Pídele a quien lo emitió un PDF estático guardado como PDF 1.4', 'Tus datos siguen aquí.'],
])('gives original-document format recovery in both languages: %s',(guidance,retention)=>{
 const source=readFileSync(new URL('./issued-statements.tsx',import.meta.url),'utf8');
 expect(source).toContain(guidance);
 expect(source).toContain(retention);
});

it('lets the issued-statement share action wrap without losing its target size',()=>{
 const css=readFileSync(new URL('./payroll-corp.css',import.meta.url),'utf8');
 expect(css).toMatch(/\.c-btn\.c-pay__share-issued \{[^}]*min-height: 48px;[^}]*white-space: normal;/);
});


it.each(['en','es'] as const)('primes one polite upload status outside the disabled fieldset in %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><IssuedStatements actorId="owner" employees={[{id:'fictional',name:'Fictional Employee',locationName:'Condado'}]}/></PortalLangProvider>);
 expect(html).toMatch(/<\/fieldset><\/form><p[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"[^>]*><\/p>/);
 expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
});
