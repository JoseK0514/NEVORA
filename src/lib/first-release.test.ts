import {afterEach, beforeEach, expect, it, rs} from "@rstest/core";
import {NextRequest} from "next/server";
import {proxy} from "../proxy";
import {firstReleasePathAvailable} from "./first-release";
import {readFeatureFlags} from "./feature-flags";
import {nativeRoleSupported} from "./native-shell/context";
import {enabledModules, pathEnabled} from "./workspace-presentation/modules";

const agreementPages = [
  "/app/availability/agreement",
  "/app/requests/agreements",
  "/app/employees/QA-1/restrictions?from=agreement-requests",
];
const agreementEndpoints = [
  "/api/employee/scheduling-restrictions",
  "/api/manager/scheduling-restrictions",
];

beforeEach(() => { rs.stubEnv("NEXT_PUBLIC_NEVORA_RELEASE_PROFILE", "first"); });
afterEach(() => { rs.unstubAllEnvs(); });

it("keeps the adjacent workforce routes and assisted activation available", () => {
  for (const path of [
    "/app/schedule/coverage", "/app/schedule/templates?week=2026-12-07", "/app/availability?week=2026-12-07",
    "/api/employee/planning/availability/normal", "/app/schedule/settings",
    "/app/requests/hub", "/app/exchange", "/app/exchange/swap", "/app/exchange/callout",
    "/api/employee/exchange", "/app/availability", "/app/notifications", "/api/employee/messages/notifications/first",
    "/app/timecards/corrections", "/app/payroll-export", "/api/payroll-export/receipts",
    "/app/settings/clocker/pins", "/api/clocker/north/punch", "/app/settings/time-off",
    "/app/account/delete", "/onboarding/activate", "/api/onboarding/owner-activation",
  ]) expect(firstReleasePathAvailable(path), path).toBe(true);
});

it("closes deferred pages, writes and native features regardless of workspace opt-ins", async () => {
  const modules = enabledModules([], true);
  expect(modules).toEqual({timeOff:true, breaks:true, marketplace:true, updates:false, payStatements:false});
  expect(enabledModules(["breaks"]).breaks).toBe(false);
  expect(pathEnabled("/app/exchange", enabledModules(["marketplace"]))).toBe(false);
  expect(readFeatureFlags({
    NEVORA_PAYROLL_ENABLED:"true", NEVORA_COMMERCE_ENABLED:"true", NEVORA_OWNER_ADVISOR_ENABLED:"true",
    NEVORA_CLOCKER_PUNCH_ENABLED:"true", NEVORA_MOBILE_ACCESS_ENABLED:"true",
  })).toMatchObject({payroll:false, commerce:false, ownerAdvisor:false, clockerPunch:true, mobileAccess:true});
  expect(nativeRoleSupported("EMPLOYEE")).toBe(true);
  expect(nativeRoleSupported("OWNER")).toBe(false);
  for (const path of ["/app/reports", "/app/payroll", "/app/exchange/open-shifts", "/api/open-shifts", "/app/schedule/shift-requests", "/app/settings/features#module-payStatements", "/app/settings/clocker/photos/", "/onboarding", "/api/clocker/north/face-verification"])
    expect(pathEnabled(path), path).toBe(false);
  const settings = await proxy(new NextRequest("https://example.test/app/settings/branding"));
  expect(settings?.headers.get("location")).toBe("https://example.test/app/settings");
  const mutation = await proxy(new NextRequest("https://example.test/api/manager/communications", {method:"POST"}));
  expect(mutation?.status).toBe(404);
  const exportPage = await proxy(new NextRequest("https://example.test/app/payroll-export"));
  expect(exportPage?.headers.get("x-middleware-next")).toBe("1");
});

it("defers agreement pages and commands without gating Availability", async () => {
  for (const path of agreementPages) {
    expect(pathEnabled(path), path).toBe(false);
    const response = await proxy(new NextRequest(`https://example.test${path}`));
    expect(response?.headers.get("location"), path).toBe("https://example.test/app");
  }
  for (const path of agreementEndpoints) {
    const response = await proxy(new NextRequest(`https://example.test${path}`, {method:"POST"}));
    expect(response?.status, path).toBe(404);
  }
});

it("keeps public signup and billing deferred while allowing the assisted activation page", async () => {
  rs.stubEnv("NEVORA_COMMERCE_ENABLED", "true");
  for (const path of ["/onboarding", "/onboarding/verify", "/pages/plans", "/pages/nevora-billing-return"]) {
    const response = await proxy(new NextRequest(`https://example.test${path}`));
    expect(response?.headers.get("location"), path).toBe("https://example.test/login");
  }
  expect(await proxy(new NextRequest("https://example.test/onboarding/activate"))).toBeUndefined();
});

it("keeps the full profile available for qualifying the parent workflows", () => {
  rs.stubEnv("NEXT_PUBLIC_NEVORA_RELEASE_PROFILE", "full");
  expect(enabledModules([], true).payStatements).toBe(true);
  expect(firstReleasePathAvailable("/app/reports")).toBe(true);
  for (const path of [...agreementPages, ...agreementEndpoints]) expect(pathEnabled(path), path).toBe(true);
  expect(nativeRoleSupported("OWNER")).toBe(true);
});

const omittedEndpoints = [
  "/api/workforce/pto-accrual", "/api/staff-tasks/commands", "/api/staff-tasks/query",
  "/api/staff-tasks/context", "/api/staff-tasks/history", "/api/staff-tasks/operations/fixture",
  "/api/workspace-presentation", "/api/workspace-presentation/logo",
  "/api/clocker/photos/review", "/api/clocker/north/photos/fixture", "/api/owner/activity",
];
it.each(omittedEndpoints)("defers omitted workflow endpoint %s at the proxy", async path => {
  expect(firstReleasePathAvailable(path)).toBe(false);
  const response = await proxy(new NextRequest(`https://example.test${path}`, {method:"POST"}));
  expect(response?.status).toBe(404);
  expect(await response?.json()).toEqual({error:"not_found"});
});
it("preserves retained logo reads and adjacent workforce commands", () => {
  for (const path of ["/api/workspace-presentation/logo/fixture", "/api/workforce/leave", "/api/workforce/settings", "/api/clocker/north/punch"])
    expect(firstReleasePathAvailable(path), path).toBe(true);
});
it("keeps omitted workflow endpoints available in the full profile", async () => {
  rs.stubEnv("NEXT_PUBLIC_NEVORA_RELEASE_PROFILE", "full");
  rs.stubEnv("NEVORA_COMMERCE_ENABLED", "false");
  for (const path of omittedEndpoints) {
    expect(firstReleasePathAvailable(path), path).toBe(true);
    expect(await proxy(new NextRequest(`https://example.test${path}`, {method:"POST"}))).toBeUndefined();
  }
});
