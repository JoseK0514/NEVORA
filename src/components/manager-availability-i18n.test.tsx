import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, rs} from '@rstest/core';
import type {ReactNode} from 'react';
import {PortalLangProvider} from '@/lib/i18n/portal-lang';
const m=rs.hoisted(()=>({role:'OWNER' as 'OWNER'|'MANAGER',lang:'en' as 'en'|'es', deadline:null as string|null, receipt:false, receiptArgs:[] as unknown[]}));
rs.mock('@/lib/scheduling/route-receipt.server',()=>({hasScheduleReceipt:async(...args:unknown[])=>{m.receiptArgs=args;return m.receipt;}}));
rs.mock('@/lib/activation/language.server',()=>({readPortalLanguage:async()=>({language:m.lang})}));
rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:async()=>({employee:{id:'owner',role:m.role}})}));
rs.mock('@/lib/auth/permissions',()=>({MANAGER_ROLES:['OWNER','MANAGER'],requireRoles:async()=>({role:'OWNER'})}));
rs.mock('@/lib/company-access/operational-scope.server',()=>({withOperationalCompany:async(_proof:unknown,load:()=>Promise<unknown>)=>({state:'ready',data:await load()})}));
rs.mock('@/lib/data/employees',()=>({listEmployees:async()=>[{id:'fixture',active:true,primaryLocationId:'main',eligibleLocationIds:['main','east']},{id:'other',active:true,primaryLocationId:'main',eligibleLocationIds:['main']}],listLocations:async()=>[{id:'main',shortName:'Main'},{id:'east',shortName:'East'}]}));
rs.mock('@/lib/data/availability',()=>({listTeamAvailabilityWindows:async()=>[{id:'morning',employeeId:'fixture',dayOfWeek:1,startTime:'08:00',endTime:'12:00',source:'NORMAL'}]}));
rs.mock('@/lib/data/availability-submissions',()=>({listAvailabilitySubmissionStatuses:async()=>[{employeeId:"fixture",employeeName:"Fictional worker",submitted:false,windowCount:0},{employeeId:"other",employeeName:"Other worker",submitted:true,windowCount:0}]}));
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
  const hrefs = [...html.matchAll(/href="([^"]*edit=deadline[^"]*)"/g)].map(match => match[1].replaceAll('&amp;', '&'));
  expect(hrefs).toEqual(Array(2).fill('/app/availability?week=2026-12-14&edit=deadline&filter=missing'));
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

it('shows usual hours without a weekly submission and keeps the selected scheduling location', async () => {
  m.lang = 'en';
  const page = await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-11-30', week: '2026-12-07', location: 'east', fromSchedule: true });
  const html = renderToStaticMarkup(<PortalLangProvider lang="en">{page}</PortalLangProvider>).replaceAll('&amp;', '&').replaceAll('\u00a0',' ');
  expect(html).toContain('Fictional worker');
  expect(html).not.toContain('Other worker');
  expect(html).toContain('8:00 AM');
  expect(html).toContain('Usual hours');
  expect(html).toContain('/app/schedule?week=2026-12-07&location=east');
  expect(html).toContain('/app/availability?week=2026-12-14&location=east&from=schedule');
});

it('does not display another location’s staff when the selected location has closed', async () => {
  const page = await ManagerAvailability({ timeZone: 'UTC', currentWeek: '2026-12-07', location: 'retired', fromSchedule: true });
  const html = renderToStaticMarkup(<PortalLangProvider lang="en">{page}</PortalLangProvider>);
  expect(html).toContain('This location is unavailable');
  expect(html).not.toContain('Fictional worker');
});

it('opens the eligible reminder inside an individual planning row for the selected week', async () => {
  m.lang = 'en';
  m.deadline = '2099-01-01T12:00:00Z';
  const args = {timeZone:'America/Puerto_Rico',currentWeek:'2026-12-07',week:'2026-12-14',fromSchedule:true};
  try {
    const html = renderToStaticMarkup(<PortalLangProvider lang="en">{await ManagerAvailability(args)}</PortalLangProvider>);
    expect(html).toMatch(/<details[^>]*>(?:(?!<\/details>)[\s\S])*?aria-label="Remind Fictional worker"/);
    m.deadline = null;
    const noDeadline = renderToStaticMarkup(<PortalLangProvider lang="en">{await ManagerAvailability(args)}</PortalLangProvider>);
    expect(noDeadline).not.toContain('aria-label="Remind Fictional worker"');
  } finally {
    m.deadline = null;
  }
});

it('shows only the contextual deadline editor in both languages and retains civil input after failure', async () => {
 for (const lang of ['en','es'] as const) {
  m.lang=lang;
  const page=await ManagerAvailability({timeZone:'America/Puerto_Rico',currentWeek:'2030-10-07',week:'2030-10-14',location:'east',fromSchedule:true,byPerson:true,employeeId:'fixture',initialFilter:'missing',editDeadline:true,deadlineError:'INVALID_DEADLINE',deadlineInput:'2030-10-13T09:00'});
  const html=renderToStaticMarkup(<PortalLangProvider lang={lang}>{page}</PortalLangProvider>).replaceAll('&amp;','&');
  const context='/app/availability?week=2030-10-14&location=east&from=schedule&by=person&employeeId=fixture&filter=missing';
  expect(html).toContain(`href="${context}"`);
  expect(html).toContain(`name="availabilityReturn" value="${context}"`);
  expect(html).toContain('name="returnTo" value="/app/availability"');
  expect(html).toContain('name="availabilityDeadline" value="2030-10-13T09:00"');
  expect(html).toContain('role="alert"');
  expect(html).toContain(lang==='en'?'This cutoff applies to everyone at all locations':'Esta fecha límite aplica a todo el personal de todas las ubicaciones');
  expect(html).toContain(lang==='en'?'Availability deadline':'Fecha límite de disponibilidad');
  expect(html).not.toContain('id="availability-people"');
  expect(html).not.toContain('/app/schedule/settings');
 }
});

it('restores the selected submission filter after deadline save so the current cutoff stays visible',async()=>{
 m.lang='en';
 const page=await ManagerAvailability({timeZone:'America/Puerto_Rico',currentWeek:'2030-10-07',week:'2030-10-14',location:'east',fromSchedule:true,byPerson:true,initialFilter:'submitted'});
 const html=renderToStaticMarkup(<PortalLangProvider lang="en">{page}</PortalLangProvider>).replaceAll('&amp;','&');
 expect(html).toContain('href="/app/availability?week=2030-10-14&location=east&from=schedule&by=person&edit=deadline&filter=submitted"');
 expect(html).toContain('aria-pressed="true">Sent');
 expect(html).toContain('aria-label="Deadline"');
});

it('confirms a saved or removed deadline only when this session holds the receipt, in both languages', async () => {
  const args = { timeZone: 'America/Puerto_Rico', currentWeek: '2026-11-30', week: '2026-12-07', location: 'east', deadlineSaved: '1' };
  try {
    for (const lang of ['en', 'es'] as const) {
      m.lang = lang; m.receipt = true; m.deadline = '2099-01-01T12:00:00Z';
      const saved = renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerAvailability(args)}</PortalLangProvider>);
      expect(saved).toMatch(new RegExp(`role="status"><span>${lang === 'es' ? 'Fecha límite de disponibilidad guardada.' : 'Availability deadline saved.'}</span>`));
      m.deadline = null;
      const removed = renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerAvailability(args)}</PortalLangProvider>);
      expect(removed).toMatch(new RegExp(`role="status"><span>${lang === 'es' ? 'Se quitó la fecha límite de disponibilidad.' : 'Availability deadline removed.'}</span>`));
      expect(m.receiptArgs.slice(1)).toEqual([{ week: '2026-12-07', location: 'east', deadlineSaved: '1' }, '/app/availability']);
      m.receipt = false;
      const unconfirmed = renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerAvailability(args)}</PortalLangProvider>);
      expect(unconfirmed).not.toContain(lang === 'es' ? 'guardada.' : 'deadline saved.');
    }
    m.lang = 'en'; m.receipt = true; m.receiptArgs = [];
    const failed = renderToStaticMarkup(<PortalLangProvider lang="en">{await ManagerAvailability({ ...args, deadlineError: 'INVALID_DEADLINE' })}</PortalLangProvider>);
    expect(failed).not.toContain('deadline saved.');
    expect(m.receiptArgs).toEqual([]);
  } finally { m.lang = 'en'; m.receipt = false; m.receiptArgs = []; m.deadline = null; }
});

it('takes an Owner back to Requests, a Manager back to Things to do, and Schedule\'s menu back to Schedule', async () => {
  try {
    for (const lang of ['en', 'es'] as const) {
      m.lang = lang; m.role = 'OWNER';
      const owner = renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-12-07' })}</PortalLangProvider>);
      expect(owner).toMatch(new RegExp(`href="/app/requests/hub"[^>]*>(?:(?!</a>).)*${lang === 'es' ? 'Solicitudes' : 'Requests'}`));
      expect(owner).not.toContain('href="/app/inbox"');
      const fromSchedule = renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-12-07', fromSchedule: true })}</PortalLangProvider>);
      expect(fromSchedule).not.toContain('href="/app/requests/hub"');
      m.role = 'MANAGER';
      const manager = renderToStaticMarkup(<PortalLangProvider lang={lang}>{await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-12-07' })}</PortalLangProvider>);
      expect(manager).toContain('href="/app/inbox"');
      expect(manager).not.toContain('href="/app/requests/hub"');
    }
  } finally { m.lang = 'en'; m.role = 'OWNER'; }
});

it('offers no reminder, retry or reminder note when the first release profile removes the reminder routes', async () => {
  const previous = process.env.NEXT_PUBLIC_NEVORA_RELEASE_PROFILE;
  try {
    for (const deadline of ['2099-01-01T12:00:00Z', null]) {
      m.deadline = deadline;
      process.env.NEXT_PUBLIC_NEVORA_RELEASE_PROFILE = 'first';
      const off = renderToStaticMarkup(<PortalLangProvider lang="en">{await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-12-07', initialFilter: 'missing' })}</PortalLangProvider>);
      expect(off).not.toContain('Remind Fictional worker');
      expect(off).not.toContain('b-rem-need');
      expect(off).not.toContain('Couldn’t check if a reminder can go.');
      delete process.env.NEXT_PUBLIC_NEVORA_RELEASE_PROFILE;
      const on = renderToStaticMarkup(<PortalLangProvider lang="en">{await ManagerAvailability({ timeZone: 'America/Puerto_Rico', currentWeek: '2026-12-07', initialFilter: 'missing' })}</PortalLangProvider>);
      expect(on).toContain(deadline ? 'Remind Fictional worker' : 'b-rem-need');
    }
  } finally {
    m.deadline = null;
    if (previous === undefined) delete process.env.NEXT_PUBLIC_NEVORA_RELEASE_PROFILE; else process.env.NEXT_PUBLIC_NEVORA_RELEASE_PROFILE = previous;
  }
});
