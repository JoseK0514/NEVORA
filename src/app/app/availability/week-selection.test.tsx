import { expect, it, rs } from '@rstest/core';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const fixture = rs.hoisted(() => ({ lang: 'en' as 'en' | 'es', list: rs.fn(async () => []), requestsEnabled: true }));
rs.mock('@/lib/auth/session', () => ({ requireSession: async () => ({ id: 'fictional-worker', role: 'EMPLOYEE' }), requireSessionMutationProof: async () => ({}) }));
rs.mock('@/components/employee-mobile/planning', () => ({ ResponsiveEmployeePlanning: ({ children, intakeOpen }: { children: ReactNode; intakeOpen: boolean }) => <div data-intake-open={intakeOpen}>{children}</div> }));
rs.mock('@/components/availability-signature', () => ({ AvailabilitySignatureEditor: ({ note }: { note: ReactNode }) => <form aria-label="Availability editor">{note}</form> }));
rs.mock('@/lib/employee-view-authority.server', () => ({ employeeViewAuthority: () => 'fixture-authority' }));
rs.mock('@/lib/data/workspaces', () => ({ getWorkspace: async () => ({ timeZone: 'America/Puerto_Rico' }) }));
rs.mock('@/lib/workspace-presentation/current.server', () => ({ moduleEnabled: async () => fixture.requestsEnabled }));
rs.mock('@/lib/data/availability', () => ({ listAvailability: fixture.list }));
rs.mock('@/lib/data/week-settings', () => ({ getUpcomingAvailabilityWeek: async () => null }));
rs.mock('@/lib/i18n/page-lang.server', () => ({ readPageLang: async () => fixture.lang }));
import AvailabilityPage from './page';

it.each(['en', 'es'] as const)('offers recovery for an invalid week without opening recurring availability (%s)', async lang => {
  fixture.lang = lang;
  const html = renderToStaticMarkup(await AvailabilityPage({ searchParams: Promise.resolve({ week: '2026-12-08' }) }));
  expect(html).toContain(lang === 'en' ? 'That schedule week is not valid.' : 'Esa semana del horario no es válida.');
  expect(html).toContain('href="/app/availability"');
  expect(html).not.toContain('<form');
  expect(fixture.list).not.toHaveBeenCalled();
});

it.each([true, false])('matches the Time off intake setting on Availability (%s)', async requestsEnabled => {
  fixture.lang = 'en';
  fixture.requestsEnabled = requestsEnabled;
  const html = renderToStaticMarkup(await AvailabilityPage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain('Your manager uses these hours when assigning future shifts.');
  expect(html).toContain(`data-intake-open="${requestsEnabled}"`);
  expect(html.includes('href="/app/requests?tab=new"')).toBe(requestsEnabled);
});
