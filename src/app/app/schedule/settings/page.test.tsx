import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, rs } from '@rstest/core';
import ScheduleSettingsPage from "./page";
import { listLocations } from "@/lib/data/employees";
import { listLocationStaffingSettings } from "@/lib/data/schedule-health";
import { listEmployeeHourTargets, listCoverageWindows } from "@/lib/data/schedule-health";
import { requireRoles } from "@/lib/auth/permissions";
import { getWorkspace } from "@/lib/data/workspaces";
import { getWeekSettings } from "@/lib/data/week-settings";
import {
  fuelRuleLocations,
  fuelRuleStaffing,
  fuelRuleCoverageWindows,
} from "../../../../test/fixtures/fuel-scheduling-rules";
import { calculateScheduleHealth } from "../../../../lib/scheduling/schedule-health";

const access=rs.hoisted(()=>({denied:false}));
rs.mock('@/lib/company-access/operational-scope.server',()=>({withOperationalCompany:async(_proof:unknown,load:()=>Promise<unknown>)=>access.denied?{state:'unavailable',reason:'access_denied'}:{state:'ready',data:await load(),coverage:{kind:'COMPANY',locationIds:[]},authority:'fixture',observedAt:'2026-10-14T12:00:00Z',validForMs:15000}}));
rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:async()=>({employee:{id:'reviewer',role:'MANAGER'},sessionTokenHash:'a'.repeat(64)})}));
rs.mock("@/lib/data/workspaces",()=>({getWorkspace:rs.fn(async()=>({timeZone:"America/Puerto_Rico"}))}));
rs.mock("@/lib/data/week-settings",()=>({getWeekSettings:rs.fn(async()=>({availabilityDeadline:"2030-10-04T13:00:00.000Z"}))}));
rs.mock("../actions",()=>({setAvailabilityDeadlineAction:rs.fn(),saveAvailabilityDeadlineInlineAction:rs.fn()}));
rs.mock("@/lib/data/positions",()=>({listPositions:async()=>[]}));
rs.mock("@/lib/data/shift-change-policy",()=>({readShiftChangePolicy:async()=>null}));
rs.mock("@/lib/data/notification-transactions",()=>({neonNotificationExecutor:()=>({})}));


rs.mock("@/lib/auth/permissions", () => ({
  MANAGER_ROLES: ["OWNER", "MANAGER"],
  requireRoles: rs.fn(async()=>({id:"reviewer",role:"MANAGER"})),
}));


rs.mock("@/lib/data/employees", () => ({
  listLocations: rs.fn(async () => fuelRuleLocations),
}));
rs.mock("@/lib/data/schedule-health", () => ({
  listLocationStaffingSettings: rs.fn(),
  listEmployeeHourTargets: rs.fn(async () => []),
  listCoverageWindows: rs.fn(async () => fuelRuleCoverageWindows),
}));
rs.mock("@/app/app/schedule/settings/actions", () => ({
  saveScheduleHealthSettingsAction: rs.fn(),
  saveScheduleHealthSettingsFormAction: rs.fn(),
  addCoverageWindowFormAction: rs.fn(),
  replaceCoverageWindowPositionRequirementsAction: rs.fn(),
  addCoverageWindowAction: rs.fn(),
  deleteCoverageWindowAction: rs.fn(),
  saveShiftChangePolicyAction:async()=>({status:'conflict'}),
}));
rs.mock("next/link", () => ({
  default: ({ href, children, ...props }: ComponentProps<"a">) =>
    createElement("a", { href, ...props }, children),
}));

beforeEach(() => {
  access.denied=false;
  rs.mocked(requireRoles).mockResolvedValue({id:"reviewer",role:"MANAGER",firstName:"QA",lastName:"Reviewer",primaryLocationId:"loc-1"});
  rs.mocked(listEmployeeHourTargets).mockResolvedValue([]);
  rs.mocked(listCoverageWindows).mockResolvedValue(fuelRuleCoverageWindows);
  rs.mocked(listLocations).mockResolvedValue(fuelRuleLocations.map(location => ({ ...location, updatedAt: '2030-10-01 00:00:00+00' })));
  rs.mocked(listLocationStaffingSettings).mockResolvedValue(
    fuelRuleStaffing.map((s, i) => ({ ...s, locationName: `Fuel ${i + 1}` })),
  );
});

it("opens weekly hour targets from the copy receipt", async () => {
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({week: "2026-12-07", open: "hours"})}));
  const hours = html.split("<details").find(group => group.includes('id="target-hours"'));
  expect(hours?.split(">")[0]).toContain('open=""');
});

it("keeps every rule group and native fragment destination available from section navigation", async () => {
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({})}));
  expect(html).toMatch(/<h1[^>]*>Schedule settings<\/h1>/);
  // Release 1 (board O-ScheduleRules): rows that open in place, in the board's order, each with what it means.
  const order = ["Weekly hour targets", "Staffing per location", "Recurring coverage", "Availability deadline", "Shift requests"].map(name => html.indexOf(`<span class="c-rules__t">${name}</span>`));
  expect(order.every(index => index > 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  for (const id of ["rules-deadline", "rules-policy"]) {
    expect(html).toContain(`id="${id}"`);
  }
  // Sections keep the ids other pages link to (Owner setup, Team member detail).
  for (const id of ["coverage-staffing", "target-hours", "coverage-windows"]) expect(html).toContain(`id="${id}"`);
  expect(html).toContain('id="staffing-loc-1"');
  // Phase 2 (C9): Direction B for real, so the rules carry no older-kit parts (Quiet, Wave B).
  expect(html).not.toMatch(/class="[^"]*\b(?:q-(?!sheet|page q-sheet|sr")|wb-|wc-|wa-|sig-|nv-)/);
  expect(html).not.toContain('Save staffing and hours');
  expect(html).toMatch(/href="\/app\/schedule\?week=\d{4}-\d{2}-\d{2}"/);
});

it("labels staffing and Lead controls separately while retaining submitted field names", async () => {
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({})}));
  expect(html).toContain('aria-label="FUEL – 2 minimum staff per shift"');
  expect(html).toContain('aria-label="FUEL – 2 designated lead required"');
  expect(html).toContain('name="lead-configured-loc-1"');
  expect(html).not.toMatch(/<label[^>]*class="[^"]*rules-staffing-row/);
});

it("gives empty staffing and employee groups actionable setup paths without creating defaults", async () => {
  rs.mocked(listLocations).mockResolvedValue([]);
  rs.mocked(listLocationStaffingSettings).mockResolvedValue([]);
  rs.mocked(listCoverageWindows).mockResolvedValue([]);
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({})}));
  expect(html).toContain('href="/app/settings/locations"');
  expect(html).toContain('href="/app/employees"');
  expect(html).toContain('Add a location first. <a href="/app/settings/locations" class="c-link">Locations</a>');
  expect(html).not.toContain('name="locationId"');
});

it("retains editable zero and blank hour values and an employee fragment destination", async () => {
  rs.mocked(listEmployeeHourTargets).mockResolvedValue([{
    employeeId: "TEAM-1", employeeName: "Avery Chen", role: "EMPLOYEE",
    primaryLocationId: "loc-1", targetWeeklyHours: undefined, maximumWeeklyHours: 0,
    eligibleLocationIds: ["loc-1"], positionIds: [],
  }]);
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({})}));
  expect(html).toContain('id="target-TEAM-1"');
  expect(html).toMatch(/name="target-TEAM-1"[^>]*value=""/);
  expect(html).toMatch(/name="maximum-TEAM-1"[^>]*value="0"/);
  expect(html).toContain('step="0.25"');
});

it("exposes route validation and success feedback with alert/status semantics", async () => {
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({error: "duplicate_window", windowDeleted: "1"})}));
  expect(html).toMatch(/role="alert"[^>]*>(?:<svg[\s\S]*?<\/svg><span>)?That coverage period already exists/);
  expect(html).toMatch(/role="status"[^>]*>(?:<svg[\s\S]*?<\/svg><span>)?Coverage period removed/);
});

it("retains Owner policy editing and Manager read-only policy access", async () => {
  const manager = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({})}));
  // Phase 2 (C9): the Manager reads the policy under the rule's own row, with who sets it.
  expect(manager).toContain('An Owner sets these.');
  expect(manager).toContain('How requests are approved');
  expect(manager).not.toContain('Save trade policy');
  rs.mocked(requireRoles).mockResolvedValue({id:"reviewer",role:"OWNER",firstName:"QA",lastName:"Reviewer",primaryLocationId:"loc-1"});
  const owner = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({})}));
  expect(owner).toContain('Save trade policy');
  expect(owner).toContain('Save coverage policy');
  expect(owner.match(/name="expectedRevision" value="0"/g)).toHaveLength(2);
});

it("resolves staffing, selector and expected-period labels from the same canonical location identity", async () => {
  const html = renderToStaticMarkup(
    await ScheduleSettingsPage({ searchParams: Promise.resolve({}) }),
  );
  expect(html).toContain("FUEL – 2");
  expect(html).toContain("FUEL – 110");
  expect(html).not.toMatch(/Fuel [12]|FUEL - (?:2|110)/);
  expect(html).toMatch(/name="staffing-loc-1"[^>]*value="2"/);
  expect(html).toMatch(/name="staffing-loc-2"[^>]*value="6"/);
  expect(html).toContain("6:30 AM – 2:00 PM");
  expect(html).toContain("2:00 PM – 9:00 PM");
  expect(html).not.toContain("6:00 AM – 2:00 PM");
});

it("renders configured staffing and Lead values rather than hardcoding business defaults", async () => {
  rs.mocked(listLocationStaffingSettings).mockResolvedValue([
    {
      ...fuelRuleStaffing[0],
      minimumStaffPerShift: 3,
      requiresDesignatedLead: false,
    },
    {
      ...fuelRuleStaffing[1],
      minimumStaffPerShift: 8,
      requiresDesignatedLead: true,
    },
  ]);
  const html = renderToStaticMarkup(
    await ScheduleSettingsPage({ searchParams: Promise.resolve({}) }),
  );
  expect(html).toMatch(/name="staffing-loc-1"[^>]*value="3"/);
  expect(html).toMatch(/name="staffing-loc-2"[^>]*value="8"/);
  expect(html).not.toMatch(/name="lead-loc-1"[^>]*checked/);
  expect(html).toMatch(/name="lead-loc-2"[^>]*checked/);
});

it("evaluates all confirmed periods without inventing FUEL – 110 weekdays or subtracting breaks", () => {
  const health = calculateScheduleHealth({
    shifts: [],
    employees: [],
    locations: fuelRuleStaffing.map((s) => ({
      id: s.locationId,
      name: s.locationName,
      minimumStaffPerShift: s.minimumStaffPerShift,
      requiresDesignatedLead: s.requiresDesignatedLead,
    })),
    coverageWindows: fuelRuleCoverageWindows,
    weekDates: [
      "2026-10-05",
      "2026-10-06",
      "2026-10-07",
      "2026-10-08",
      "2026-10-09",
      "2026-10-10",
      "2026-10-11",
    ],
  });
  const fuel2 = health.coverageBlocks.filter((b) => b.locationId === "loc-1");
  expect(fuel2).toHaveLength(14);
  for (const date of [
    "2026-10-05",
    "2026-10-06",
    "2026-10-07",
    "2026-10-08",
    "2026-10-09",
  ])
    expect(
      fuel2
        .filter((b) => b.date === date)
        .map((b) => [b.startTime, b.endTime, b.gap]),
    ).toEqual([
      ["06:30", "14:00", 2],
      ["14:00", "21:00", 2],
    ]);
  for (const date of ["2026-10-10", "2026-10-11"])
    expect(
      fuel2
        .filter((b) => b.date === date)
        .map((b) => [b.startTime, b.endTime, b.gap]),
    ).toEqual([
      ["07:00", "14:00", 2],
      ["14:00", "21:00", 2],
    ]);
  const fuel110 = health.coverageBlocks.filter((b) => b.locationId === "loc-2");
  expect(fuel110).toHaveLength(4);
  for (const date of ["2026-10-10", "2026-10-11"])
    expect(
      fuel110
        .filter((b) => b.date === date)
        .map((b) => [b.startTime, b.endTime, b.gap]),
    ).toEqual([
      ["07:00", "13:30", 6],
      ["13:30", "20:00", 6],
    ]);
});

it("keeps FUEL – 2 staff isolated from FUEL – 110 during the confirmed weekend periods", () => {
  const health = calculateScheduleHealth({
    shifts: ["lead", "barista"].map((employeeId) => ({
      id: employeeId,
      employeeId,
      locationId: "loc-1",
      date: "2026-10-10",
      startTime: "07:00",
      endTime: "14:00",
      isDesignatedLead: employeeId === "lead",
    })),
    employees: [
      { eligibleLocationIds: ["loc-1", "loc-2"], positionIds: [],
        id: "lead",
        name: "Lead",
        role: "LEAD",
        active: true,
        targetWeeklyHours: 7,
      },
      { eligibleLocationIds: ["loc-1", "loc-2"], positionIds: [],
        id: "barista",
        name: "Barista",
        role: "EMPLOYEE",
        active: true,
        targetWeeklyHours: 7,
      },
    ],
    locations: fuelRuleStaffing.map((s) => ({
      id: s.locationId,
      name: s.locationName,
      minimumStaffPerShift: s.minimumStaffPerShift,
      requiresDesignatedLead: s.requiresDesignatedLead,
    })),
    coverageWindows: fuelRuleCoverageWindows,
    weekDates: ["2026-10-10"],
  });
  expect(
    health.coverageBlocks.find(
      (b) => b.locationId === "loc-1" && b.startTime === "07:00",
    ),
  ).toMatchObject({ assignedStaff: 2, gap: 0, covered: true });
  expect(
    health.coverageBlocks
      .filter((b) => b.locationId === "loc-2")
      .map((b) => [
        b.startTime,
        b.endTime,
        b.assignedStaff,
        b.gap,
        b.leadCovered,
      ]),
  ).toEqual([
    ["07:00", "13:30", 0, 6, false],
    ["13:30", "20:00", 0, 6, false],
  ]);
  expect(health.hourBalances.map((b) => b.scheduledHours)).toEqual([7, 7]);
});

it('unconfigured staffing displays a blank explicit required Lead choice',async()=>{rs.mocked(listLocationStaffingSettings).mockResolvedValue([{locationId:'new',locationName:'New',minimumStaffPerShift:null,requiresDesignatedLead:null}]);const html=renderToStaticMarkup(await ScheduleSettingsPage({searchParams:Promise.resolve({})}));expect(html).toMatch(/select[^>]*name="lead-choice-new"[^>]*required/);expect(html).toMatch(/<option value="" disabled="" selected="">Choose<\/option><option value="true">Required<\/option>/);expect(html).not.toMatch(/name="staffing-new"[^>]*value="[0-9]/);});

it("preserves configured customer location names without Fuel-specific normalization", async () => {
  rs.mocked(listLocations).mockResolvedValue(fuelRuleLocations.map(l => ({...l, updatedAt: '2030-10-01 00:00:00+00', shortName: l.id === "loc-1" ? "FUEL - 2" : "Northside West"})));
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams:Promise.resolve({})}));
  expect(html).toContain("FUEL - 2");
  expect(html).toContain("Northside West");
  expect(html).not.toContain("FUEL – 2");
});

rs.mock('@/lib/data/shift-change-policy',()=>({readShiftChangePolicy:async()=>null}));
rs.mock('@/lib/data/notification-transactions',()=>({neonNotificationExecutor:()=>({})}));

rs.mock('next/navigation',()=>({useRouter:()=>({refresh:()=>{}})}));

it('does not load global scheduling rules after a current-source denial (presentation boundary)',async()=>{access.denied=true;rs.mocked(listLocationStaffingSettings).mockClear();rs.mocked(listLocations).mockClear();const html=renderToStaticMarkup(await ScheduleSettingsPage({searchParams:Promise.resolve({})}));expect(html).toContain('<h1>Scheduling rules</h1>');expect(listLocationStaffingSettings).not.toHaveBeenCalled();expect(listLocations).not.toHaveBeenCalled();});

// This suite checks server-page composition. Mounted lifetime behavior has its own browser harness.
rs.mock('@/components/company-access/scoped-read-frame',()=>({ScopedReadFrame:({children,unavailable}:{children?:React.ReactNode;unavailable?:React.ReactNode})=>children??unavailable??null}));

it('does not read the workspace or availability deadline after current-source denial', async () => {
  access.denied = true;
  rs.mocked(getWorkspace).mockClear();
  rs.mocked(getWeekSettings).mockClear();
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams: Promise.resolve({week: "2030-10-07"})}));
  expect(html).toContain('<h1>Scheduling rules</h1>');
  expect(html).not.toContain('name="availabilityDeadline"');
  expect(getWorkspace).not.toHaveBeenCalled();
  expect(getWeekSettings).not.toHaveBeenCalled();
});

it("renders the selected week's deadline with workspace-local input and safe return destination",async()=>{
 const html=renderToStaticMarkup(await ScheduleSettingsPage({searchParams:Promise.resolve({week:"2030-10-07",deadlineSaved:"1"})}));
 expect(html).toContain('name="weekStart" value="2030-10-07"');
 expect(html).toContain('name="returnTo" value="/app/schedule/settings"');
 expect(html).toContain('name="availabilityDeadline" value="2030-10-04T09:00"');
 expect(html).toContain('id="deadline-date-button"');
 expect(html).toContain('type="time" step="60" required=""');
 expect(html).toContain('class="deadline-zone">AST</span>');
 expect(html).not.toContain('type="datetime-local"');
 expect(html).toContain('role="status">Availability deadline saved.');
 expect(html).toContain('href="/app/schedule?week=2030-10-07"');
});

it('groups schedule tools and preserves the reviewed roster context', async () => {
  const context = '/app/schedule?week=2030-09-30&location=loc-1&day=2030-10-02';
  const html = renderToStaticMarkup(await ScheduleSettingsPage({searchParams:Promise.resolve({week:'2030-09-30',rosterReturn:context})}));
  expect(html).toMatch(/<h1[^>]*>Schedule settings<\/h1>/);
  expect(html).toContain('Recurring hours and staffing for each location');
  expect(html).toContain('/app/schedule/shift-times?week=2030-09-30&amp;rosterReturn=');
  expect(html).toContain('/app?week=2030-09-30&amp;view=activity&amp;rosterReturn=');
  expect(html).toContain('name="rosterReturn" value="/app/schedule?week=2030-09-30&amp;location=loc-1&amp;day=2030-10-02"');
});

it('carries the selected planner context on each recurring-period removal', async () => {
  const context = '/app/schedule?week=2037-02-02&location=loc-1&day=2037-02-03';
  const html = renderToStaticMarkup(await ScheduleSettingsPage({ searchParams: Promise.resolve({ week: '2037-02-02', rosterReturn: context }) }));
  const removals = html.match(/<form[^>]*c-rf-remove-form[^>]*>[\s\S]*?<\/form>/g) ?? [];
  expect(removals.length).toBeGreaterThan(0);
  for (const form of removals) expect(form).toContain('name="rosterReturn" value="/app/schedule?week=2037-02-02&amp;location=loc-1&amp;day=2037-02-03"');
});

it('places both schedule destinations inside semantic list items', async () => {
 const html=renderToStaticMarkup(await ScheduleSettingsPage({searchParams:Promise.resolve({week:'2030-10-07'})}));
 const list=html.match(/<ul class="c-rows"[^>]*>([\s\S]*?)<\/ul>/)?.[1]??'';
 expect(list.match(/<li>/g)).toHaveLength(2);
 expect(list).toMatch(/^<li><a/);
 expect(list).toContain('Shift times');
 expect(list).toContain('Schedule activity');
});

it("keeps assigned-shift request rules while deferring open-shift claims in the first release", async () => {
  rs.stubEnv('NEXT_PUBLIC_NEVORA_RELEASE_PROFILE', 'first');
  try {
    rs.mocked(requireRoles).mockResolvedValue({ id: 'reviewer', role: 'OWNER', firstName: 'QA', lastName: 'Owner', primaryLocationId: 'loc-1' });
    const html = renderToStaticMarkup(await ScheduleSettingsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('id="rules-policy"');
    expect(html).toContain('name="scope" value="swap"');
    expect(html).toContain('name="scope" value="coverage"');
    expect(html).not.toContain('id="rules-open-shift-claims"');
  } finally { rs.unstubAllEnvs(); }
});
