import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, rs } from '@rstest/core';

const auth = rs.hoisted(() => ({ role: "EMPLOYEE", proof: rs.fn() }));
rs.mock("@/lib/auth/session", () => ({
  requireSessionMutationProof: auth.proof,
}));
rs.mock("next/navigation", () => ({
  redirect: (destination: string) => { throw new Error(`redirect:${destination}`); },
}));

rs.mock("@/lib/workspace-presentation/current.server", () => ({ currentPresentation: async () => ({ modules: { ...presentation, payStatements: true } }) }));
const presentation = rs.hoisted(() => ({ timeOff: true, marketplace: true }));
const language = rs.hoisted(() => ({ value: "en" }));
rs.mock("@/lib/i18n/page-lang.server", () => ({ readPageLang: async () => language.value }));
const data = rs.hoisted(() => ({ requests: [] as unknown[] | Error }));
rs.mock("@/lib/data/requests", () => ({ listEmployeeTimeOffRequests: async () => { if (data.requests instanceof Error) throw data.requests; return data.requests; } }));
rs.mock("@/lib/data/workspaces", () => ({ getWorkspace: async () => ({ timeZone: "America/Puerto_Rico" }) }));

import RequestsHubPage from "./page";
import { onlyB, withoutB } from "@/components/owner-b/test-support";

beforeEach(() => {
  language.value = "en"; presentation.timeOff = true; presentation.marketplace = true;
  auth.proof.mockReset();
  // A complete proof: the hub binds its view to the employee id and session token hash.
  auth.proof.mockImplementation(async () => ({ employee: { id: 'fictional', firstName: 'Fictional', lastName: 'Employee', role: auth.role, primaryLocationId: 'loc-1' }, sessionTokenHash: 'a'.repeat(64) }));
});

afterEach(() => { rs.unstubAllEnvs(); });

it.each(["OWNER", "EMPLOYEE", "LEAD"])("keeps first-release tracking focused for %s", async role => {
  rs.stubEnv("NEXT_PUBLIC_NEVORA_RELEASE_PROFILE", "first");
  auth.role = role;
  const html = renderToStaticMarkup(await RequestsHubPage());
  expect(html).not.toContain("/app/availability/agreement");
  expect(html).not.toContain("/app/requests/agreements");
  expect(html).not.toMatch(/agreed hours|agreed availability/i);
  if (role === "OWNER") expect(html).toContain('href="/app/availability"');
  else expect(html).toContain("Track time off, shift changes, and time corrections.");
});

it.each(["EMPLOYEE", "LEAD"])("retains the request destinations for %s", async (role) => {
  auth.role = role;
  const full = renderToStaticMarkup(await RequestsHubPage()), html = withoutB(full);
  // Direction B (phones): before the private read, the Requests hero and a checking card, with no request rows.
  expect(onlyB(full)).toContain(">Requests</h1>"); expect(onlyB(full)).toContain("Checking your current requests…"); expect(onlyB(full)).not.toContain("requestId=");
  // New time off and shift activity lead to the canonical employee screens.
  expect(html).toContain('href="/app/requests?tab=new"');
  expect(html).toContain('>Request time off<');expect(html).not.toContain('>New request<');
  expect(html).toContain('Track your time off, shift changes, correction requests and agreed hours.');
  expect(html).toContain('href="/app/exchange"');
  expect(auth.proof).toHaveBeenCalledOnce();
});

// Review B2 (NV-136): no silent redirect; a manager is told whose page it is and gets a way to Things to do.
it.each(["MANAGER"])("explains to %s that the page is for employees, before rendering employee request content", async (role) => {
  auth.role = role;
  const html = renderToStaticMarkup(await RequestsHubPage());
  expect(html).toContain("This Requests page is for employees");
  expect(html).toContain('href="/app/inbox"');
  expect(html).not.toContain("Track your time off, shift changes, correction requests and agreed hours.");
});

it("does not render the hub when session verification rejects access", async () => {
  auth.proof.mockRejectedValue(new Error("redirect:/login"));
  await expect(RequestsHubPage()).rejects.toThrow("redirect:/login");
});

it("lists the person's own time off, waiting first, and never turns a failed read into no requests", async () => {
  auth.role = "EMPLOYEE";
  data.requests = [
    { id: "w", status: "PENDING", startDate: "2030-10-29", endDate: "2030-10-30", createdAt: "2030-10-19T12:00:00Z" },
    { id: "a", status: "APPROVED", startDate: "2030-11-13", endDate: "2030-11-13", createdAt: "2030-10-17T12:00:00Z" },
  ];
  const html = withoutB(renderToStaticMarkup(await RequestsHubPage()));
  // Upscale S4: the state is said once, by the card ("Waiting for your manager"); decided rows say theirs in grey text.
  expect(html).toContain("requestId=w"); expect(html).toContain("requestId=a");
  expect(html.indexOf("requestId=w")).toBeLessThan(html.indexOf("requestId=a"));
  expect(html).toContain(">Waiting for your manager<"); expect(html).not.toContain(">Waiting<"); expect(html).toContain('c-meta">Approved<');
  expect(html).not.toContain("waiting for approval"); expect(html).not.toContain("c-pill");
  expect(html).toContain("2 days");
  data.requests = new Error("read failed");
  const failed = withoutB(renderToStaticMarkup(await RequestsHubPage()));
  expect(failed).toContain("Couldn’t load your requests");
  expect(failed).not.toContain("No time-off requests yet");
  data.requests = [];
});


it.each(["en", "es"])("gives the Owner canonical review and history destinations in %s", async lang => {
  auth.role = "OWNER"; language.value = lang;
  const html = renderToStaticMarkup(await RequestsHubPage());
  for (const href of ["/app/requests?tab=pending", "/app/requests?tab=approved", "/app/requests?tab=declined", "/app/exchange?tab=pending", "/app/exchange?tab=activity", "/app/timecards/corrections", "/app/requests/agreements", "/app/availability"])
    expect(html).toContain(`href="${href}"`);
  expect(html).toContain(lang === "es" ? "Cambios a la disponibilidad acordada" : "Agreed availability changes");
  expect(html).toContain('href="/app/requests?tab=closed&amp;from=requests"');
  expect(html).toContain(lang === "es" ? "Días libres retirados y cancelados" : "Withdrawn and cancelled time off");
  expect(html).not.toContain("This Requests page is for employees");
  expect(html).not.toContain("<form");
  expect(html).not.toContain("requestId=");
});

it("keeps existing records accessible while intake is closed without offering new requests", async () => {
  auth.role = "OWNER"; presentation.timeOff = false; presentation.marketplace = false;
  const html = renderToStaticMarkup(await RequestsHubPage());
  expect(html).toContain("New requests are off");
  expect(html).toContain("New swaps and coverage are off");
  expect(html).toContain('href="/app/requests?tab=approved"');
  expect(html).toContain('href="/app/exchange?tab=pending"');
  expect(html).not.toContain("tab=new");
});

it.each(["EMPLOYEE","LEAD"])("retains personal tracking paths for %s after both intake modules close",async role=>{
 auth.role=role;presentation.timeOff=false;presentation.marketplace=false;language.value="es";
 const html=withoutB(renderToStaticMarkup(await RequestsHubPage()));
 expect(html).toContain("Consultar una solicitud");
 for(const href of ["/app/requests?filter=all","/app/exchange?tab=requests&amp;from=requests","/app/my-time?view=corrections","/app/availability/agreement"])
  expect(html).toContain('href="'+href+'"');
 expect(html).not.toContain("tab=new");expect(html).not.toContain('href="/app/timecards/corrections"');
 expect(html).not.toContain("Cambios de turno que enviaste");
});
