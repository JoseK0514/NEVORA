import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, rs} from '@rstest/core';
import type {ReactNode} from 'react';
import {PortalLangProvider} from '@/lib/i18n/portal-lang';
const m=rs.hoisted(()=>({lang:'en' as 'en'|'es', deadline:null as string|null}));
rs.mock('@/lib/activation/language.server',()=>({readPortalLanguage:async()=>({language:m.lang})}));
rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:async()=>({employee:{id:'owner',role:'OWNER'}})}));
rs.mock('@/lib/auth/permissions',()=>({MANAGER_ROLES:['OWNER','MANAGER'],requireRoles:async()=>({role:'OWNER'})}));
rs.mock('@/lib/company-access/operational-scope.server',()=>({withOperationalCompany:async(_proof:unknown,load:()=>Promise<unknown>)=>({state:'ready',data:await load()})}));
rs.mock('@/lib/data/employees',()=>({listEmployees:async()=>[],listLocations:async()=>[]}));
rs.mock('@/lib/data/availability',()=>({listTeamAvailabilityWindows:async()=>[]}));
rs.mock('@/lib/data/availability-submissions',()=>({listAvailabilitySubmissionStatuses:async()=>[{employeeId:"fixture",employeeName:"Fictional worker",submitted:false,windowCount:0}]}));
rs.mock('@/lib/data/week-settings',()=>({getUpcomingAvailabilityWeek:async()=>({weekStart:'2026-12-07'}),getWeekSettings:async()=>({availabilityDeadline:m.deadline})}));
rs.mock('@/lib/notifications/config',()=>({readNotificationConfig:()=>({featureEnabled:false})}));
rs.mock('@/lib/communications/service.server',()=>({communicationAuthority:()=>"a".repeat(64)}));
rs.mock('@/components/company-access/scoped-read-frame',()=>({ScopedReadFrame:({children}:{children:ReactNode})=>children}));
rs.mock('@/components/reminders/use-reminders', () => ({ useReminders: () => ({ eligible: [], targets: [], state: () => ({ phase: 'ready' }) }) }));
import {ManagerAvailability} from './manager-availability';
it('renders management Availability in the signed-in language and keeps English text',async()=>{
 for(const lang of ['en','es'] as const){
  m.lang=lang;
  const page=await ManagerAvailability({timeZone:'America/Puerto_Rico',currentWeek:'2026-12-07'});
  const html=renderToStaticMarkup(<PortalLangProvider lang={lang}>{page}</PortalLangProvider>);
  for(const phrase of lang==='es'?['Disponibilidad','Semana del 7–13 dic','Fecha límite','Sin fijar']:['Availability','Week of Dec','Deadline','Not set'])expect(html).toContain(phrase);
  expect(html).not.toContain(lang==='es'?'>Deadline<':'>Fecha límite<');
 }
});

it('opens the deadline editor for the displayed week from both management links', async () => {
  m.lang = 'en';
  const page = await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-11-30', week: '2026-12-14' });
  const html = renderToStaticMarkup(<PortalLangProvider lang="en">{page}</PortalLangProvider>);
  const hrefs = [...html.matchAll(/href="([^"]*schedule\/settings[^"]*)"/g)].map(match => match[1].replaceAll('&amp;', '&'));
  expect(hrefs).toEqual(Array(2).fill('/app/schedule/settings?week=2026-12-14&open=deadline#rules-deadline'));
});

it('uses the Owner’s Spanish for an eligible per-person reminder', async () => {
  m.lang = 'es';
  m.deadline = '2099-01-01T12:00:00Z';
  try {
    const page = await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-12-07' });
    const html = renderToStaticMarkup(<PortalLangProvider lang="es">{page}</PortalLangProvider>);
    expect(html).toContain('aria-label="Recordar a Fictional worker"');
  } finally {
    m.deadline = null;
  }
});
