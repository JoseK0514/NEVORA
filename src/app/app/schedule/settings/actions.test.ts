import * as rstestOriginal0 from "@/lib/company-access/operational-scope.server" with { rstest: 'importActual' };
import { managementProof } from '../../../../test/fixtures/management';
import { beforeEach, expect, it, rs } from '@rstest/core';
const mocks = rs.hoisted(() => ({
  role: "MANAGER",
  unconfigured: false,
  recoveryRole: "MANAGER",
  signedOut: false,
  deleteWindow: rs.fn(),
  saveSettings: rs.fn(),
  createWindow: rs.fn(),
  replaceQuotas: rs.fn(),
}));
rs.mock("@/lib/auth/permissions", () => ({
  MANAGER_ROLES: ["OWNER", "MANAGER"],
  requireRoles: async (roles: string[]) => {
    if (mocks.signedOut) throw new Error("redirect:/login");
    if (!roles.includes(mocks.recoveryRole)) throw new Error("redirect:/app");
    return {id:"trusted-manager",role:mocks.recoveryRole};
  },
}));

rs.mock("next/navigation", () => ({
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('redirect:')) throw error;
  },
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
rs.mock("next/cache", () => ({ revalidatePath: rs.fn() }));
rs.mock("@/lib/data/schedule-health", () => ({
  listLocationStaffingSettings: rs.fn(async () => [
    {
      locationId: "loc-1",
      minimumStaffPerShift: mocks.unconfigured ? null : 2,
      requiresDesignatedLead: mocks.unconfigured ? null : true,
    },
  ]),
  listEmployeeHourTargets: rs.fn(async () => [
    { employeeId: "E", targetWeeklyHours: 24, maximumWeeklyHours: 40 },
  ]),
  saveScheduleHealthSettings: mocks.saveSettings,
  createCoverageWindow: mocks.createWindow,
  replaceCoverageWindowPositionRequirements: mocks.replaceQuotas,
  deleteCoverageWindow: mocks.deleteWindow,
}));
import { deleteCoverageWindowAction, saveScheduleHealthSettingsAction } from "./actions";
function form(target = "24", maximum = "40") {
  const data = new FormData();
  data.set("staffing-loc-1", "2");
  data.set("lead-loc-1", "on");
  data.set("lead-configured-loc-1", "true");
  data.set("target-E", target);
  data.set("maximum-E", maximum);
  return data;
}
beforeEach(() => {
  rs.clearAllMocks();
  mocks.role = "MANAGER";
  mocks.unconfigured = false;
  mocks.recoveryRole = "MANAGER";
  mocks.signedOut = false;
  mocks.deleteWindow.mockReset();
});
it.each(["OWNER", "MANAGER"])(
  "%s can save distinct target and maximum without treating target as a ceiling",
  async (role) => {
    mocks.role = role;
    await expect(
      saveScheduleHealthSettingsAction(form("24", "40")),
    ).rejects.toThrow("saved=1");
    expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ hourTargets: [
      { employeeId: "E", targetWeeklyHours: 24, maximumWeeklyHours: 40 },
    ], proof: managementProof("trusted-manager", mocks.role as "OWNER" | "MANAGER") }));
  },
);
it("a blank target retains the independently configured maximum", async () => {
  await expect(
    saveScheduleHealthSettingsAction(form("", "32")),
  ).rejects.toThrow("saved=1");
  expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ hourTargets: [
    { employeeId: "E", targetWeeklyHours: undefined, maximumWeeklyHours: 32 },
  ], proof: managementProof("trusted-manager", mocks.role as "OWNER" | "MANAGER") }));
});
it.each(["", "NaN", "-1", "169"])(
  "invalid maximum %s prevents all settings writes",
  async (maximum) => {
    await expect(
      saveScheduleHealthSettingsAction(form("24", maximum)),
    ).rejects.toThrow("invalid_hours");
    expect(mocks.saveSettings).not.toHaveBeenCalled();
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  },
);
it.each(["EMPLOYEE", "LEAD"])(
  "%s cannot write management scheduling inputs",
  async (role) => {
    mocks.role = role;
    await expect(saveScheduleHealthSettingsAction(form())).rejects.toThrow(
      "redirect:/app",
    );
    expect(mocks.saveSettings).not.toHaveBeenCalled();
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  },
);

it('blank Lead choice for unconfigured staffing prevents writes',async()=>{mocks.unconfigured=true;const data=form();data.delete('lead-loc-1');data.delete('lead-configured-loc-1');await expect(saveScheduleHealthSettingsAction(data)).rejects.toThrow('invalid_staffing');expect(mocks.saveSettings).not.toHaveBeenCalled();});
it.each(['true','false'])('explicit %s Lead choice for unconfigured staffing is saved',async choice=>{mocks.unconfigured=true;const data=form();data.delete('lead-loc-1');data.delete('lead-configured-loc-1');data.set('lead-choice-loc-1',choice);await expect(saveScheduleHealthSettingsAction(data)).rejects.toThrow('saved=1');expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ staffingSettings: [{locationId:'loc-1',minimumStaffPerShift:2,requiresDesignatedLead:choice==='true'}], proof: managementProof("trusted-manager", mocks.role as "OWNER" | "MANAGER") }));});

import {
  addCoverageWindowFormAction,
  replaceCoverageWindowPositionRequirementsAction,
  saveScheduleHealthSettingsFormAction,
} from "./actions";
it("window add sends explicit quotas and trusted actor in the same repository call", async () => {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    locationId: "loc-1",
    dayOfWeek: "1",
    startTime: "08:00",
    endTime: "12:00",
    "quota-cashier": "2",
    "quota-barista": "",
  }))
    data.set(key, value);
  data.append("quotaPositionId", "cashier");
  data.append("quotaPositionId", "barista");
  expect(await addCoverageWindowFormAction(data)).toEqual({
    success: "Coverage window added.",
  });
  expect(mocks.createWindow).toHaveBeenCalledWith({
    locationId: "loc-1",
    dayOfWeek: 1,
    startTime: "08:00",
    endTime: "12:00",
    minimumStaff: undefined,
    positionRequirements: [{ positionId: "cashier", quantity: 2 }],
    actorEmployeeId: "trusted-manager",
    proof: managementProof("trusted-manager", mocks.role as "OWNER" | "MANAGER"),
  });
});
it("clearing one quota retains the other entered quota", async () => {
  const data = new FormData();
  data.set("windowId", "window");
  data.append("quotaPositionId", "cashier");
  data.append("quotaPositionId", "barista");
  data.set("quota-cashier", "");
  data.set("quota-barista", "3");
  expect(
    await replaceCoverageWindowPositionRequirementsAction(data),
  ).toHaveProperty("success");
  expect(mocks.replaceQuotas).toHaveBeenCalledWith({
    windowId: "window",
    requirements: [{ positionId: "barista", quantity: 3 }],
    actorEmployeeId: "trusted-manager",
    proof: managementProof("trusted-manager", mocks.role as "OWNER" | "MANAGER"),
  });
});
it("missing Lead choice returns specific local feedback without writes", async () => {
  mocks.unconfigured = true;
  const data = form();
  data.delete("lead-loc-1");
  data.delete("lead-configured-loc-1");
  expect(await saveScheduleHealthSettingsFormAction(data)).toEqual({
    error: expect.stringContaining(
      "Choose whether a designated Lead is required",
    ),
  });
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

it.each(["true", "false"])(
  "preserves stale initial explicit Lead choice %s after another manager configures the location",
  async (choice) => {
    mocks.unconfigured = false;
  mocks.recoveryRole = "MANAGER";
  mocks.signedOut = false;
  mocks.deleteWindow.mockReset();
    const data = form();
    data.delete("lead-loc-1");
    data.delete("lead-configured-loc-1");
    data.set("lead-choice-loc-1", choice);
    expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty(
      "success",
    );
    expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ staffingSettings: [
      {
        locationId: "loc-1",
        minimumStaffPerShift: 2,
        requiresDesignatedLead: choice === "true",
      },
    ], proof: managementProof("trusted-manager", mocks.role as "OWNER" | "MANAGER") }));
  },
);
it("rejects a missing Lead form contract even when current configuration is non-null", async () => {
  const data = form();
  data.delete("lead-loc-1");
  data.delete("lead-configured-loc-1");
  expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty(
    "error",
  );
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});
it("rejects conflicting Lead input shapes instead of choosing one", async () => {
  const data = form();
  data.set("lead-choice-loc-1", "false");
  expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty(
    "error",
  );
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});
it("configured checkbox explicitly supports false through its form-presence marker", async () => {
  const data = form();
  data.delete("lead-loc-1");
  data.delete("lead-configured-loc-1");
  data.set("lead-configured-loc-1", "true");
  expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty(
    "success",
  );
  expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ staffingSettings: [
    {
      locationId: "loc-1",
      minimumStaffPerShift: 2,
      requiresDesignatedLead: false,
    },
  ], proof: managementProof("trusted-manager", mocks.role as "OWNER" | "MANAGER") }));
});

rs.mock('@/lib/auth/session',()=>({requireSessionMutationProof:async()=>{
  if (mocks.signedOut) throw new Error('redirect:/login?ended=1');
  return managementProof('trusted-manager', mocks.role as 'OWNER'|'MANAGER'|'EMPLOYEE'|'LEAD');
}}));

it('redirects an expired inline staffing save to sign in without writing settings', async () => {
  mocks.signedOut = true;
  await expect(saveScheduleHealthSettingsFormAction(form())).rejects.toThrow('redirect:/login?ended=1');
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

rs.mock('@/lib/data/shift-change-policy',()=>({saveShiftChangePolicy:rs.fn()}));
rs.mock('@/lib/data/notification-transactions',()=>({neonNotificationExecutor:()=>({})}));

function deleteForm() { const data = new FormData(); data.set('windowId','window'); return data; }
const managementDenied = () => Object.assign(new Error('invalid input syntax for type integer: "management_authorization"'), {code:'22P02'});
it.each(['revoked','demoted','same-manager'])('native Remove recovers expected %s authority denial without reporting success', async kind => {
  mocks.deleteWindow.mockRejectedValue(managementDenied());
  mocks.signedOut = kind==='revoked'; mocks.recoveryRole=kind==='demoted'?'EMPLOYEE':'MANAGER';
  await expect(deleteCoverageWindowAction(deleteForm())).rejects.toThrow(kind==='demoted'?'redirect:/app':'redirect:/login');
});
it.each([
  Object.assign(new Error('database connection unavailable'),{code:'08006'}),
  Object.assign(new Error('invalid input syntax for type integer: "different_guard"'),{code:'22P02'}),
  Object.assign(new Error('invalid input syntax for type integer: "management_authorization"'),{code:'23505'}),
  new Error('invalid input syntax for type integer: "management_authorization"'),
])('native Remove propagates unexpected database/infrastructure failure %# unchanged', async error => {
  mocks.deleteWindow.mockRejectedValue(error);
  await expect(deleteCoverageWindowAction(deleteForm())).rejects.toBe(error);
});

// Unit-only admission I/O; real Company/current-scope behavior and rollback are
// exercised in company-access-configuration.integration.ts.
rs.mock('@/lib/company-access/operational-scope.server', ()=>({...rstestOriginal0,assertOperationalAccess:async()=>({scope:{mode:'COMPANY',locationIds:[]},workspace:{id:'w',name:'Fictional',active:true,timeZone:'America/New_York',createdAt:'',updatedAt:'version'}})}));

it('two editors retain different employees, locations and staffing versus hours from the same initial form', async () => {
  const repo = await import('@/lib/data/schedule-health');
  const locations = ['loc-1', 'loc-2'].map(locationId => ({
    locationId, locationName: locationId, minimumStaffPerShift: 2, requiresDesignatedLead: true,
  }));
  const people = ['E', 'F'].map(employeeId => ({
    employeeId, employeeName: employeeId, role: 'EMPLOYEE', primaryLocationId: 'loc-1',
    eligibleLocationIds: ['loc-1'], positionIds: [], targetWeeklyHours: 24, maximumWeeklyHours: 40,
  }));
  rs.mocked(repo.listLocationStaffingSettings).mockResolvedValue(locations);
  rs.mocked(repo.listEmployeeHourTargets).mockResolvedValue(people);
  const initial = () => {
    const data = form();
    data.set('staffing-loc-2', '2');
    data.set('lead-configured-loc-2', 'true');
    data.set('lead-loc-2', 'on');
    data.set('target-F', '24');
    data.set('maximum-F', '40');
    data.set('rulesSaveMode', 'changes');
    return data;
  };
  const first = initial(), second = initial();
  first.set('target-E', '30');
  first.set('staffing-loc-1', '4');
  first.append('changedRule', 'target-E');
  first.append('changedRule', 'staffing-loc-1');
  second.set('maximum-F', '36');
  second.delete('lead-loc-2');
  second.append('changedRule', 'maximum-F');
  second.append('changedRule', 'lead-loc-2');

  try {
    for (const data of [first, second]) {
      expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty('success');
    }
    const [earlier, later] = mocks.saveSettings.mock.calls.map(([write]) => write);
    expect(earlier.hourTargets.map((row: {employeeId: string}) => row.employeeId)).toEqual(['E']);
    expect(earlier.staffingSettings.map((row: {locationId: string}) => row.locationId)).toEqual(['loc-1']);
    expect(later.hourTargets).toEqual([{employeeId: 'F', targetWeeklyHours: 24, maximumWeeklyHours: 36, only: 'maximum'}]);
    expect(later.staffingSettings).toEqual([{locationId: 'loc-2', minimumStaffPerShift: 2, requiresDesignatedLead: false, only: 'lead'}]);
    expect(earlier.hourTargets[0]).toMatchObject({targetWeeklyHours: 30, only: 'target'});
    expect(earlier.staffingSettings[0]).toMatchObject({minimumStaffPerShift: 4, only: 'minimum'});
  } finally {
    rs.mocked(repo.listLocationStaffingSettings).mockReset();
    rs.mocked(repo.listEmployeeHourTargets).mockReset();
  }
});

it('validates unchanged fields before accepting a limited save', async () => {
  const data = form('24', '169');
  data.set('rulesSaveMode', 'changes');
  data.append('changedRule', 'staffing-loc-1');
  expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty('error');
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

it('submitting without edits includes no staffing or hours writes', async () => {
  const data = form();
  data.set('rulesSaveMode', 'changes');
  expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty('success');
  expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({staffingSettings: [], hourTargets: []}));
});

it.each(['unknown', null])('refuses to widen a malformed limited save into a full write (%s)', async mode => {
  const data = form();
  if (mode) data.set('rulesSaveMode', mode);
  data.append('changedRule', 'target-E');
  expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty('error');
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

it('rejects a changed field outside the current editable roster', async () => {
  const data = form();
  data.set('rulesSaveMode', 'changes');
  data.append('changedRule', 'target-removed');
  expect(await saveScheduleHealthSettingsFormAction(data)).toHaveProperty('error');
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

it('explains how to split recurring coverage across midnight without writing',async()=>{
 const data=new FormData();for(const [key,value]of Object.entries({locationId:'loc-1',dayOfWeek:'1',startTime:'22:00',endTime:'06:00'}))data.set(key,value);
 expect(await addCoverageWindowFormAction(data)).toEqual({error:'For coverage across midnight, add two periods. End the first at 12:00 AM, then start the second at 12:00 AM on the next day.'});
 expect(mocks.createWindow).not.toHaveBeenCalled();
 expect(data.get('startTime')).toBe('22:00');expect(data.get('endTime')).toBe('06:00');
});
it.each([['1','22:00','00:00','24:00'],['2','00:00','06:00','06:00']])('accepts each daily part of overnight coverage',async(day,start,end,storedEnd)=>{
 const data=new FormData();for(const[key,value]of Object.entries({locationId:'loc-1',dayOfWeek:day,startTime:start,endTime:end}))data.set(key,value);
 expect(await addCoverageWindowFormAction(data)).toEqual({success:'Coverage window added.'});
 expect(mocks.createWindow).toHaveBeenCalledWith(expect.objectContaining({dayOfWeek:Number(day),startTime:start,endTime:storedEnd}));
});
