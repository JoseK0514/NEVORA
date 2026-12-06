import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';

// Fictional reads only: the page's own role, scope, payroll and brand inputs.
const fixture = rs.hoisted(() => ({ role: "OWNER", payroll: false, payTools: false, canReview: false }));
rs.mock("next/link", () => ({ default: ({ href, children, prefetch: _prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => createElement("a", { href, ...props }, children) }));
rs.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); }, usePathname: () => "/app/more", useRouter: () => ({ refresh: () => undefined }) }));
rs.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ id: "fictional", role: fixture.role, firstName: "Ana", lastName: "Colón" }),
  requireSessionMutationProof: async () => ({ employee: { id: "fictional", role: fixture.role }, sessionTokenHash: "a".repeat(64) }) }));
rs.mock("@/lib/payroll/service", () => ({ payrollFeatureEnabled: () => fixture.payroll, readPayrollCapabilities: async () => ({ enabled: fixture.payroll, canReview: fixture.canReview, canConfigure: false, canApprove: false, internalCalculatorAvailable: false, bankCompatibility: "UNVERIFIED" }) }));
rs.mock("@/lib/company-access/operational-scope.server", () => ({ readOperationalAuthority: async () => ({ state: "ready", employeeId: "fictional", role: "MANAGER", source: "LEGACY_ADOPTION", scope: { mode: "COMPANY", locationIds: [] }, scopeRevision: 1, authority: "fictional", locations: [], observedAt: "2026-11-14T12:00:00Z", validForMs: 15000 }) }));
rs.mock("@/lib/workspace-presentation/current.server", () => ({ currentBrand: async () => ({ words: "standard", modules: { timeOff:true, marketplace:true, breaks:true, updates:true, payStatements:fixture.payTools } }) }));
rs.mock("@/lib/data/workspaces", () => ({ getWorkspace: async () => ({ id: "w", name: "Fictional Workspace", timeZone: "America/Puerto_Rico", active: true }) }));
rs.mock("@/lib/reports/service", () => ({ readReports: async () => ({ state: "unavailable" }) }));
rs.mock("@/components/notification-bell", () => ({ NotificationCount: () => null }));
rs.mock("@/components/portal-signout", () => ({ PortalSignout: ({ children }: { children: ReactNode }) => createElement("form", null, children) }));
rs.mock("@/lib/employee-view-authority.server", () => ({ employeeViewAuthority: () => "fictional" }));
rs.mock("@/lib/data/employee-profile.server", () => ({ readEmployeeProfile: async () => null }));
rs.mock("@/lib/data/availability", () => ({ listAvailability: async () => [] }));
rs.mock("@/components/employee-b/account-b", () => ({ EmployeeMoreB: () => null }));

import MorePage from "./page";

beforeEach(() => { fixture.role = "OWNER"; fixture.payroll = false; fixture.payTools = false; fixture.canReview = false; });
afterEach(() => { rs.unstubAllEnvs(); });

// Review Nov 14 (AR-13, JR-4): an Owner's phone More leads to the subscription, only where this deployment has billing on.
it("lists Plan and billing for an Owner only while billing is on for this deployment", async () => {
  expect(renderToStaticMarkup(await MorePage())).not.toContain('href="/app/billing"');
  rs.stubEnv("NEVORA_COMMERCE_ENABLED", "true");
  const out = renderToStaticMarkup(await MorePage());
  expect(out.match(/<a href="\/app\/billing" class="c-row c-row--one"/g)).toHaveLength(1);
  expect(out).toContain('<span class="c-row__title">Plan and billing</span>');
  // It follows Settings and comes before Help.
  expect(out.indexOf('href="/app/settings"')).toBeLessThan(out.indexOf('href="/app/billing"'));
  expect(out.indexOf('href="/app/billing"')).toBeLessThan(out.indexOf('href="/app/help"'));
});
it("never lists Plan and billing for a Manager", async () => {
  fixture.role = "MANAGER";
  rs.stubEnv("NEVORA_COMMERCE_ENABLED", "true");
  const out = renderToStaticMarkup(await MorePage());
  expect(out).not.toContain('href="/app/billing"');
  expect(out).toContain('href="/app/help"');
});

it('keeps authorized Owner Payroll prominent in More after Requests takes its phone tab', async () => {
 fixture.payTools = true;
 fixture.payroll = true;
 fixture.canReview = true;
 const html = renderToStaticMarkup(await MorePage());
 expect(html.match(/href="\/app\/payroll"/g)).toHaveLength(1);
 expect(html.indexOf('href="/app/payroll"')).toBeLessThan(html.indexOf('href="/app/reports"'));
 fixture.canReview = false;
 expect(renderToStaticMarkup(await MorePage())).not.toContain('href="/app/payroll"');
 fixture.canReview = true;
 fixture.payroll = false;
 expect(renderToStaticMarkup(await MorePage())).not.toContain('href="/app/payroll"');
 fixture.payroll = true;
 fixture.role = 'MANAGER';
 expect(renderToStaticMarkup(await MorePage())).not.toContain('href="/app/payroll"');
});
