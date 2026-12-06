import {MobileRecoveryRequest,MobileRecoveryReset} from './mobile-access/recovery-views';
import {MobileActivationView} from './mobile-access/activation-view';
import {AccessHelpView} from './mobile-access/help-view';
import {EmployeeHomeQuietView} from './employee-home-quiet';
import {afterEach,describe,expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {QuietAuthShell} from './auth-premium/auth-shell';


import {ActivationInvitationView} from '@/app/activate/activation-invitation';
import {AUTH_COPY} from '@/lib/auth-copy';

rs.mock('next/navigation',()=>({useRouter:()=>({refresh:()=>{},push:()=>{}})}));
afterEach(()=>{ rs.unstubAllEnvs(); });

describe('Frozen mobile access integration',()=>{
 it('keeps the rollout off by default and exposes real Help only after explicit enablement',()=>{
  rs.stubEnv('NEVORA_MOBILE_ACCESS_ENABLED',undefined);
  expect(renderToStaticMarkup(<QuietAuthShell lang="en" t={AUTH_COPY.en}>Content</QuietAuthShell>)).not.toContain('data-mobile-access="true"');
  rs.stubEnv('NEVORA_MOBILE_ACCESS_ENABLED','false');
  expect(renderToStaticMarkup(<QuietAuthShell lang="en" t={AUTH_COPY.en}>Content</QuietAuthShell>)).not.toContain('data-mobile-access="true"');
  rs.stubEnv('NEVORA_MOBILE_ACCESS_ENABLED','true');
  const html=renderToStaticMarkup(<QuietAuthShell lang="es" t={AUTH_COPY.es}>Content</QuietAuthShell>);
  expect(html).toContain('data-mobile-access="true"');
  expect(html).toContain('/access-help');
  expect(html).toContain('Ayuda');
  expect(html).toContain('href="/access-help?from=login"');
 });
 it('offers Employee ID assistance at recovery without adding an account lookup or changing inputs',()=>{
  const html=renderToStaticMarkup(<MobileRecoveryRequest hydrated busy={false} done={false} message="" onSubmit={()=>{}} lang="es"/>);
  expect(html).toContain('recovery-id-help');
  expect(html).toContain('name="employeeId"');expect(html).toContain('name="email"');
  expect(html.match(/<form\b/g)).toHaveLength(1);
 });
 it('preserves bounded raw or isolated reset proof transport and password bounds in the mobile form',()=>{
  const html=renderToStaticMarkup(<MobileRecoveryReset lang="en" hydrated busy={false} done={false} message="" onSubmit={()=>{}} proofRef={()=>{}}/>);
  expect(html).toContain('minLength="43"');expect(html).toContain('maxLength="4096"');
  expect(html).not.toContain('maxLength="1024"');

 });
 it('localizes activation without calling a syntactically valid invitation verified',()=>{
  const html=renderToStaticMarkup(<MobileActivationView lang="es" phase="ready" workspaceName="Actual configured workplace" loginHref="/login?activated=1" onSubmit={()=>{}}/>);
  /* B7 wording (NV-187) */expect(html).toContain('Crea tu contraseña');expect(html).toContain('Actual configured workplace');
  expect(html).not.toMatch(/Invitation verified|invitación verificada/i);
  expect(html).not.toContain('maxLength="1024"');
  expect(html).not.toContain('activation-employee-id');
 });
 it('renders the confirmed-success receipt ID with the ordinary sign-in destination',()=>{
  const html=renderToStaticMarkup(<MobileActivationView lang="es" phase="activated" employeeId="CONFIRMED-FIXTURE-ID" loginHref="/login?activated=1" onSubmit={()=>{}}/>);
  expect(html).toContain('ID de empleado');expect(html).toContain('CONFIRMED-FIXTURE-ID');
  expect(html).toContain('href="/login?activated=1"');expect(html).toContain('readOnly=""');
 });
});

it('places optional onboarding below the real Home heading without replacing the data view',()=>{
 const html=renderToStaticMarkup(<EmployeeHomeQuietView home={null} status="loading" refreshing={false} onRetry={()=>{}} ownTimeSlot={null} intro={<p>Optional onboarding fixture</p>}/>);
 expect(html).toContain('Optional onboarding fixture');
 expect(html.indexOf('Optional onboarding fixture')).toBeGreaterThan(html.indexOf('<h1>Home</h1>'));
 expect(html).toContain('data-home-state="loading"');
});

it('keeps the desktop activation presentation during server rendering even with mobile rollout enabled',()=>{
 const html=renderToStaticMarkup(<ActivationInvitationView mobileAccess phase="ready" workspaceName="Configured workplace" loginHref="/login" onSubmit={()=>{}}/>);
 expect(html).toContain('<h1>Set up your account</h1>');
  // Phase 5 (PB-016): each rule is the helper line of its own field (the desktop pair, not the phone card).
 expect(html).toContain('class="ar-rule" id="activation-password-hint"');expect(html).not.toContain('ma-card');
});

it('offers receipt review as an in-place action instead of navigating to the same completed page',()=>{
 const html=renderToStaticMarkup(<MobileRecoveryRequest hydrated busy={false} done message="" onSubmit={()=>{}} lang="en" onReview={()=>{}}/>);
 expect(html).toMatch(/<button[^>]*type="button"[^>]*>Review your details<\/button>/);
});

it('does not allow a private Owner inquiry to submit natively before hydration',()=>{
 const html=renderToStaticMarkup(<AccessHelpView topic="owner-contact" lang="en" from="login" supportEmail="support@example.invalid" ownerEmail="support@example.invalid"/>);
 expect(html).toMatch(/<fieldset[^>]*disabled=""/);
 expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
});

it.each(['invalid','unavailable','outcome_unknown'] as const)('never displays a success ID in the unconfirmed mobile %s phase',phase=>{
 const html=renderToStaticMarkup(<MobileActivationView lang="en" phase={phase} loginHref="/login" onSubmit={()=>{}}/>);
 expect(html).not.toContain('activation-employee-id');if(phase!=='unavailable')expect(html).not.toContain('<form');
 expect(html).toContain('href="/login"');
});

it.each(['en', 'es'] as const)('gives the mobile skip target a localized landmark in %s', lang => {
  rs.stubEnv('NEVORA_MOBILE_ACCESS_ENABLED', 'true');
  const html = renderToStaticMarkup(<QuietAuthShell lang={lang} t={AUTH_COPY[lang]}><form /></QuietAuthShell>);
  const name = lang === 'en' ? 'Account access' : 'Acceso a la cuenta';
  const welcome = lang === 'en' ? 'NEVORA welcome page' : 'Página de bienvenida de NEVORA';
  expect(html).toContain(`aria-label="${welcome}"`);
  expect(html).toContain('href="#access-content"');
  expect(html).toContain(`<section id="access-content" aria-label="${name}" tabindex="-1">`);
  expect(html).toContain(`>${AUTH_COPY[lang].signInHelp}</a>`);
});

it('only offers the mobile language switch in multilingual builds', () => {
  rs.stubEnv('NEVORA_MOBILE_ACCESS_ENABLED', 'true');
  const shell = () => renderToStaticMarkup(<QuietAuthShell lang="en" t={AUTH_COPY.en}>Content</QuietAuthShell>);
  rs.stubEnv('NEXT_PUBLIC_NEVORA_ENGLISH_ONLY', 'false');
  expect(shell()).toContain('class="ma-language"');
  rs.stubEnv('NEXT_PUBLIC_NEVORA_ENGLISH_ONLY', 'true');
  expect(shell()).not.toContain('class="ma-language"');
});
