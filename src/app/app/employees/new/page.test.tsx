import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, rs } from '@rstest/core';

const access=rs.hoisted(()=>({denied:false}));
rs.mock('@/lib/company-access/operational-scope.server',()=>({withOperationalCompany:async(_proof:unknown,load:()=>Promise<unknown>)=>access.denied?{state:'unavailable',reason:'access_denied'}:{state:'ready',data:await load(),coverage:{kind:'COMPANY',locationIds:[]},authority:'fixture',observedAt:'2026-10-14T12:00:00Z',validForMs:15000}}));
rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:async()=>({employee:{id:'reviewer',role:'MANAGER'},sessionTokenHash:'a'.repeat(64)})}));

const m = rs.hoisted(() => ({ role: "MANAGER", noLocations: false, importAvailable: false, employees: undefined as { id: string; role: string }[] | null | undefined }));
rs.mock("@/lib/onboarding/roster-import-available.server", () => ({ rosterImportAvailable: () => m.importAvailable }));
beforeEach(() => { m.importAvailable = false; m.role = "MANAGER"; m.noLocations = false; access.denied=false; });

rs.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
    createElement("a", { href, ...props }, children),
}));
rs.mock("@/lib/auth/permissions", () => ({
  MANAGER_ROLES: ["OWNER", "MANAGER"],
  requireRoles: async () => ({ id: "actor", role: m.role }),
}));
rs.mock("@/lib/data/employees", () => ({
  listEmployees: async () => { if (m.employees === null) throw Error("read failed"); return m.employees ?? []; },
  listLocations: async () => [
    { id:"loc",workspaceId:"w",clockerKey:"loc",name:"Main Office",shortName:"Main",active: !m.noLocations },
  ],
}));
rs.mock("@/lib/data/positions", () => ({ listPositions: async () => [] }));

rs.mock("@/app/app/employees/actions", () => ({ createEmployeeFormAction: rs.fn() }));

import NewEmployeePage from "./page";

it("keeps native selects and role options (presentation smoke)", async () => {
  m.role = "MANAGER";
  const manager = renderToStaticMarkup(
    await NewEmployeePage({ searchParams: Promise.resolve({}) }),
  );
  // Release 1 (O-AddEmployee): Role and Location are native selects side by side; step 1 ends with Next.
  expect(manager.match(/<select[^>]*class="c-in"/g)).toHaveLength(2);
  expect(manager).toContain("Step 1 of 2");
  expect(manager).not.toContain('value="OWNER"');
  expect(manager).toMatch(/name="id"[^>]*maxLength="128"|maxLength="128"[^>]*name="id"/);
  expect(manager.match(/maxLength="160"/g)).toHaveLength(2);
  expect(manager).toMatch(/type="email"[^>]*maxLength="254"|maxLength="254"[^>]*type="email"/);
  expect(manager).toContain('id="new-employee-form"');

  m.role = "OWNER";
  const owner = renderToStaticMarkup(
    await NewEmployeePage({ searchParams: Promise.resolve({}) }),
  );
  expect(owner.match(/<select[^>]*class="c-in"/g)).toHaveLength(2);
  expect(owner).toContain('value="OWNER"');
});

it("preserves submitted field names, required contact fields and optional email", async () => {
  const html = renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) }));
  for (const name of ["id", "firstName", "lastName", "phone", "email", "role", "primaryLocationId"]) {
    expect(html).toContain(`name="${name}"`);
  }
  const fields = html.match(/<input[^>]+>/g) ?? [];
  expect(fields.filter(field => /name="(?:id|firstName|lastName|phone)"/.test(field)).every(field => field.includes('required=""'))).toBe(true);
  expect(fields.find(field => field.includes('name="email"'))).not.toContain('required=""');
  expect(html).toContain('value="EMPLOYEE" selected=""');
  // A sheet, so Cancel (to Team) is the one way back: in the phone header, and in the card footer on tablets and desktop
  // (each shown at its own width only). Closing F1 (NV-257): tablets and desktop also go back with "‹ Team" over the title.
  expect(html.match(/href="\/app\/employees"/g)).toHaveLength(3);
  expect(html).toMatch(/<a href="\/app\/employees" class="c-formhead__up">.*?Team<\/a>/);
  expect(html).toMatch(/<div class="c-form-foot"><a href="\/app\/employees" class="c-btn c-btn--secondary b-rowact b-rowact--quiet">Cancel<\/a><button type="button" class="c-btn">Next<\/button><\/div>/);
  expect(html).toContain("Email (optional)");
  // Nov 14, 2026 inspection (BR-14): the field says what leaving it empty means, tied to the input for screen readers.
  expect(html).toContain('<span id="new-email-help">Without an email, this person can clock in on the tablet but can’t sign in to NEVORA.</span>');
  expect(html).toMatch(/<input id="new-email"[^>]*aria-describedby="new-email-help"/);
});

it("blocks creation when no active location exists and supplies the Owner setup route", async () => {
  m.noLocations = true;
  m.role = "OWNER";
  const owner = renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) }));
  expect(owner).not.toContain('value="loc"');
  expect(owner).toMatch(/<button[^>]*type="button"[^>]*disabled=""[^>]*>Next</);
  expect(owner).toContain('href="/app/settings/locations"');
  m.role = "MANAGER";
  const manager = renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) }));
  expect(manager).not.toContain('href="/app/settings/locations"');
  expect(manager).toMatch(/<button[^>]*type="button"[^>]*disabled=""[^>]*>Next</);
});

it("announces a server validation error without rendering untrusted error codes", async () => {
  const html = renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({ error: '<script>invalid</script>' }) }));
  expect(html).toContain('role="alert"');
  expect(html).not.toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>invalid</script>");
});

// Review 30 (D09): the closed state names the page ("Add employee", Phase 2 gate) and keeps Return to Home as its one step.
it('honors company-read denial before loading employee-creation catalogs (presentation boundary)',async()=>{access.denied=true;const html=renderToStaticMarkup(await NewEmployeePage({searchParams:Promise.resolve({})}));expect(html).toContain('<h1>Add employee</h1>');expect(html).toContain('Company-wide access needed');expect(html).toContain('Return to Home');expect(html).not.toContain('new-employee-form');});

// This suite checks server-page composition. Mounted lifetime behavior has its own browser harness.
rs.mock('@/components/company-access/scoped-read-frame',()=>({ScopedReadFrame:({children,unavailable}:{children?:React.ReactNode;unavailable?:React.ReactNode})=>children??unavailable??null}));

// Review 30 (D05): the dates are details about the person, so they are on step 1 ("Their details"), after the location.
it("offers the three optional employment dates on step 1, none required", async () => {
  const html = renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) }));
  const stepOne = html.slice(html.indexOf('<div class="c-step">'), html.indexOf('<div class="c-step" hidden'));
  expect(stepOne).toContain('name="hireDate"');
  expect(stepOne.indexOf('name="primaryLocationId"')).toBeLessThan(stepOne.indexOf('name="hireDate"'));
  // D03: the floor is worded for a person, not the date's raw minimum.
  expect(html).toContain('data-underflow="Enter a date in 1900 or later"');
  const fields = html.match(/<input[^>]+>/g) ?? [];
  for (const name of ["hireDate", "terminationDate", "birthDate"]) {
    const field = fields.find(input => input.includes(`name="${name}"`));
    expect(field, name).toContain('type="date"');
    expect(field, name).not.toContain('required=""');
  }
  expect(html).toContain("Termination date (optional)");
  expect(html).toContain("It doesn’t deactivate anyone.");
});


it.each([
  ["OWNER", true, true], ["MANAGER", true, false], ["OWNER", false, false],
] as const)("shows the roster import shortcut for role %s and availability %s", async (role, available, visible) => {
  m.role = role;
  m.importAvailable = available;
  const html = renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) }));
  expect(html.includes('href="/app/employees/import"')).toBe(visible);
});

it("suggests the next Employee ID from staff IDs, leaves Owners out, and stays blank when the read fails", async () => {
  const input = (html: string) => html.match(/<input[^>]*id="new-id"[^>]*>/)?.[0] ?? "";
  m.employees = [{ id: "OWNER-1", role: "OWNER" }, { id: "0041", role: "EMPLOYEE" }, { id: "0042", role: "MANAGER" }];
  expect(input(renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) })))).toContain('value="0043"');
  m.employees = [{ id: "OWNER-1", role: "OWNER" }, { id: "DM-01", role: "EMPLOYEE" }];
  expect(input(renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) })))).not.toContain("value=");
  m.employees = null;
  expect(input(renderToStaticMarkup(await NewEmployeePage({ searchParams: Promise.resolve({}) })))).not.toContain("value=");
  m.employees = undefined;
});
