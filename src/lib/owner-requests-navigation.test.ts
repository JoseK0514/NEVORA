import { describe, expect, it } from '@rstest/core';
import { activeMobileTab, activeNavigationHref, managementNavigationGroups, mobileMoreForRole, mobileTabsForRole, navigationForRole, sidebarActiveHref, sidebarNavigation } from './navigation';
import { finderItems, rankFinder } from './finder';
import { ALL_MODULES_ON } from './workspace-presentation/modules';
import type { PayrollCapabilities } from './payroll/contracts';

const payroll: PayrollCapabilities = { enabled: true, canReview: true, canConfigure: true, canApprove: true, internalCalculatorAvailable: false, bankCompatibility: 'UNVERIFIED' };
const hub = '/app/requests/hub';

describe('Owner Requests entry points', () => {
  it('keeps Requests on desktop, phone and finder with and without payroll review', () => {
    for (const caps of [undefined, payroll, { ...payroll, canReview: false }]) {
      const items = sidebarNavigation('OWNER', navigationForRole('OWNER', caps));
      expect(items.find(item => item.href === hub)).toEqual({ href: hub, label: 'Requests', icon: 'requests' });
      expect(managementNavigationGroups(items)[0].items.map(item => item.href)).toContain(hub);
      expect(mobileTabsForRole('OWNER', caps).map(item => item.href)).toEqual(['/app', '/app/schedule', hub, '/app/timecards', '/app/employees']);
      expect(rankFinder(finderItems('OWNER', caps, null), 'requests').find(item => item.group === 'Pages')?.href).toBe(hub);
      expect(mobileMoreForRole('OWNER', caps, {modules:ALL_MODULES_ON}).some(item => item.href === '/app/payroll')).toBe(Boolean(caps?.canReview));
    }
  });
  it('uses one parent for requests and retains Schedule, Time and Home ownership', () => {
    const items = sidebarNavigation('OWNER', navigationForRole('OWNER', payroll));
    for (const path of [hub, '/app/requests', '/app/requests?requestId=fictional', '/app/exchange', '/app/exchange/swap', '/app/exchange/callout']) {
      expect(activeNavigationHref('OWNER', path, payroll)).toBe(hub);
      expect(sidebarActiveHref('OWNER', path, items, payroll)).toBe(hub);
      expect(activeMobileTab('OWNER', path, payroll)).toBe(hub);
    }
    // Jose (Dec 5, 2026): an Owner reaches Availability from Requests; opened from Schedule's menu it stays with Schedule.
    for (const path of ['/app/availability', '/app/availability/agreement', '/app/availability?week=2026-12-07&filter=missing']) {
      expect(sidebarActiveHref('OWNER', path, items, payroll)).toBe(hub);
      expect(activeMobileTab('OWNER', path, payroll)).toBe(hub);
    }
    for (const path of ['/app/availability?week=2026-12-07&from=schedule', '/app/exchange/open-shifts']) {
      expect(sidebarActiveHref('OWNER', path, items, payroll)).toBe('/app/schedule');
      expect(activeMobileTab('OWNER', path, payroll)).toBe('/app/schedule');
    }
    expect(activeMobileTab('OWNER', '/app/inbox', payroll)).toBe('/app');
    expect(activeMobileTab('OWNER', '/app/timecards/corrections', payroll)).toBe('/app/timecards');
    expect(activeMobileTab('OWNER', '/app/payroll', payroll, {modules:ALL_MODULES_ON})).toBe('more');
    expect(activeMobileTab('OWNER', '/app/payroll-export')).toBe('/app/timecards');
  });
  it('keeps the overview while disabled intake modules hide their individual links', () => {
    const context = { modules: { ...ALL_MODULES_ON, timeOff: false, marketplace: false } };
    const items = navigationForRole('OWNER', undefined, context);
    expect(items.map(item => item.href)).toContain(hub);
    expect(items.map(item => item.href)).not.toContain('/app/requests');
    expect(items.map(item => item.href)).not.toContain('/app/exchange');
    const finder = finderItems('OWNER', undefined, null, context);
    expect(finder.some(item => item.href === hub)).toBe(true);
    expect(finder.some(item => item.href === '/app/requests' || item.href === '/app/exchange')).toBe(false);
    expect(mobileTabsForRole('OWNER', undefined, context).some(item => item.href === hub)).toBe(true);
    expect(activeNavigationHref('OWNER', '/app/requests', undefined, context)).toBeUndefined();
    expect(activeNavigationHref('OWNER', '/app/exchange', undefined, context)).toBeUndefined();
    expect(navigationForRole('MANAGER').map(item => item.href)).not.toContain(hub);
  });
});
