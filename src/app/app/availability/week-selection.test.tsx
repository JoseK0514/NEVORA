import { expect, it, rs } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';

const fixture = rs.hoisted(() => ({ lang: 'en' as 'en' | 'es', list: rs.fn(async () => []) }));
rs.mock('@/lib/auth/session', () => ({ requireSession: async () => ({ id: 'fictional-worker', role: 'EMPLOYEE' }), requireSessionMutationProof: async () => ({}) }));
rs.mock('@/components/employee-mobile/planning', () => ({ ResponsiveEmployeePlanning: () => <form aria-label="Availability editor" /> }));
rs.mock('@/lib/employee-view-authority.server', () => ({ employeeViewAuthority: () => 'fixture-authority' }));
rs.mock('@/lib/data/workspaces', () => ({ getWorkspace: async () => ({ timeZone: 'America/Puerto_Rico' }) }));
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
