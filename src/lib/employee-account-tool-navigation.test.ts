import {expect, it} from '@rstest/core';
import {accountToolFromMenu, accountToolFromSchedule, accountToolReturn} from './employee-account-tool-navigation';
import {accountToolBack} from '../app/app/profile/account-tool-back';

it('returns to the entry with its label in both languages, irrespective of the tool', () => {
  for (const tool of ['calendar', 'device-alerts'] as const) {
    // Inspection Dec 1, 2026: back to Profile lands on the row that opened the page, not at the top.
    const row = tool === 'calendar' ? '#profile-calendar-link' : '#profile-alerts-link';
    expect(accountToolBack(tool, {from: 'profile'}, 'en')).toEqual({href: '/app/profile' + row, label: 'Profile'});
    expect(accountToolBack(tool, {from: 'profile'}, 'es')).toEqual({href: '/app/profile' + row, label: 'Perfil'});
    expect(accountToolBack(tool, {from: 'more'}, 'es')).toEqual({href: '/app/more', label: 'Más'});
    expect(accountToolBack(tool, {from: 'notifications'}, 'es')).toEqual({href: '/app/notifications', label: 'Notificaciones'});
  }
});

it('ignores external addresses, inherited properties and duplicate source parameters', () => {
  for (const from of [undefined, 'https://outside.example', '//outside.example', '__proto__', 'constructor', ['profile', 'notifications']]) {
    expect(accountToolReturn('calendar', {from}).href).toBe('/app/more');
    expect(accountToolReturn('device-alerts', {from}).href).toBe('/app/notifications');
  }
});

it('restores only the chosen week, day and supported Schedule view', () => {
  const context = {week: '2026-11-23', day: '2026-11-25', view: 'open'};
  const href = accountToolFromSchedule('device-alerts', context);
  expect(href).toBe('/app/profile/device-alerts?from=schedule&week=2026-11-23&day=2026-11-25&view=open');
  expect(accountToolReturn('device-alerts', {from: 'schedule', ...context}).href).toBe('/app/schedule?week=2026-11-23&day=2026-11-25&view=open');
  expect(accountToolReturn('calendar', {from: 'schedule', week: context.week, day: '2026-12-01', intent: 'swap'}).href).toBe('/app/schedule?week=2026-11-23&intent=swap');
  expect(accountToolReturn('calendar', {from: 'schedule', week: '2026-14-35', day: '../profile', view: '/somewhere'}).href).toBe('/app/schedule');
});

it('builds contextual account-menu links from known internal sections', () => {
  const schedule = new URLSearchParams('week=2026-11-23&day=2026-11-25&secret=no');
  expect(accountToolFromMenu('calendar', '/app/schedule', schedule)).toBe('/app/profile/calendar?from=schedule&week=2026-11-23&day=2026-11-25');
  expect(accountToolFromMenu('device-alerts', '/app/requests/hub', null)).toBe('/app/profile/device-alerts?from=requests');
  expect(accountToolFromMenu('device-alerts', '/app/exchange', new URLSearchParams('tab=available'))).toBe('/app/profile/device-alerts?from=exchange');
  expect(accountToolFromMenu('calendar', '/arbitrary/path', null)).toBe('/app/profile/calendar');
});
