import {expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
rs.mock('next/navigation',()=>({useRouter:()=>({refresh:()=>{},push:()=>{},replace:()=>{}}),usePathname:()=>'/app/profile/edit',useSearchParams:()=>new URLSearchParams()}));
import {EmployeeContactForm} from './employee-contact-form';
import {profileContactCopy} from '@/components/employee-mobile/profile-contact-copy';

const initial={phone:'787-555-0142',email:'ana@example.com',version:'v1',pending:null};
const render=(lang:'en'|'es',contact=initial as typeof initial|{phone:string;email:string;version:string;pending:{email:string;expiresAt:string}})=>
  renderToStaticMarkup(<EmployeeContactForm initial={contact} timeZone="America/Puerto_Rico" actorId="FICTIONAL-EMPLOYEE" lang={lang} back="/app/profile#profile-contact"/>);

it.each(['en','es'] as const)('puts Save first and Cancel back to the Profile row, Save waiting for a change (%s)',lang=>{
  const t=profileContactCopy[lang],html=render(lang);
  const actions=html.slice(html.indexOf('em-contact__actions'));
  expect(actions.indexOf(t.save)).toBeLessThan(actions.indexOf(t.cancel));
  expect(actions).toMatch(/<button type="submit" class="b-btn b-btn--teal" aria-disabled="true"/);
  expect(actions).toContain('href="/app/profile#profile-contact"');
  expect(html).not.toContain(' disabled=""');
  expect(html).toContain(t.recovery);
  expect(html).not.toContain('recovery email stays the same');
  expect(html).toMatch(/<p class="c-sr" role="status" aria-live="polite" aria-atomic="true"><\/p>/);
});

it.each([
  ['en','Check your inbox at josé@correo.mx and open the link to confirm.','The link works until 10:00 AM on Wed, Dec 2.'],
  ['es','Revisa tu bandeja de entrada en josé@correo.mx y abre el enlace para confirmar.','El enlace funciona hasta las 10:00 a. m. del miércoles, 2 de diciembre.'],
] as const)('shows a pending email with Resend and Cancel change (%s)',(lang,title,line)=>{
  const t=profileContactCopy[lang];
  const html=render(lang,{...initial,pending:{email:'josé@correo.mx',expiresAt:'2026-12-02T14:00:00.000Z'}});
  expect(html).toContain(title);
  expect(html).toContain(line);
  expect(html).toContain(t.resend);
  expect(html).toContain(t.cancelChange);
  // The confirmed address stays in the field until the link is opened.
  expect(html).toContain('value="ana@example.com"');
});
