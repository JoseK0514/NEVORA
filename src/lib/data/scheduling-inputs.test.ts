import * as rstestOriginal0 from "../../test/fixtures/business-sql-session" with { rstest: 'importActual' };
import * as rstestOriginal1 from "@/lib/company-access/operational-scope.server" with { rstest: 'importActual' };
rs.mock('./sql-session-contract',()=>rstestOriginal0);
import { managementProof } from '../../test/fixtures/management';
import { beforeEach, describe, expect, it, rs } from '@rstest/core';
const mocks = rs.hoisted(() => ({
  query: rs.fn(),
  transaction: rs.fn(),
  statements: [] as Array<{ text: string; values: unknown[] }>,
}));
rs.mock("@/lib/db", () => ({
  getDb: () =>
    Object.assign(
      (strings: TemplateStringsArray, ...values: unknown[]) => {
        const statement = { text: strings.join("?"), values };
        mocks.statements.push(statement);
        return statement;
      },
      { query: (text:string, values:unknown[]) => {
        // Like Neon, query() is lazy: awaiting it runs it, and transaction() receives it unevaluated with its text.
        const run = () => answer(text, values);
        return { text, values, then: (yes: (rows: unknown) => unknown, no: (error: unknown) => unknown) => Promise.resolve().then(run).then(yes, no) };
      }, transaction: (queries: Array<{ text: string; values: unknown[] }>) => {
        for (const query of queries) mocks.statements.push({ text: query.text, values: query.values });
        return mocks.transaction(queries);
      } },
    ),
  queryRows: (rows: unknown) => rows,
}));
function answer(text: string, values: unknown[]) {
        if (text.includes('created_at::text AS "createdAt"') && text.includes('FROM workspaces')) return [{id:'northside',name:'Northside Services',timeZone:'America/New_York',active:true,createdAt:'2030-01-01 00:00:00+00',updatedAt:'2030-01-01 00:00:00.123456+00'}];
        if ((text.includes('FROM workspaces') && !text.includes('FROM shifts')) || text.includes('WITH cancelled AS') || /FOR (?:SHARE|UPDATE)|management_authorization/.test(text)) return {text,values};
        return mocks.query(text,values);
}
import { getShiftValidationContext, listWeekShifts } from "./schedules";
import {
  listEmployeeHourTargets,
  saveEmployeeHourTargets,
  listLocationStaffingSettings,
  listCoverageWindows,
} from "./schedule-health";
import {
  replaceWeeklyAvailability,
  listWeeklyAvailability,
  setAvailabilityDeadline,
} from "./week-settings";

beforeEach(() => {
  rs.clearAllMocks();
  mocks.statements.length = 0;
  mocks.transaction.mockResolvedValue([]);
});
describe("scheduling context repository", () => {
  it("loads actual dated cross-location shifts, explicit submission metadata, normal hours and dated exceptions", async () => {
    mocks.query.mockImplementation(async (text: string) => {
      if (text.includes("FROM locations l")) return [{id:"loc-1",workspace_id:"w",active:true,workspace_active:true,time_zone:"America/Puerto_Rico"}];
      if (text.includes("FROM employees e"))
        return [
          {
            active: true,
            role: "LEAD",
            eligible_location_ids: ["loc-1", "loc-2"],
            target_weekly_hours: "24",
            maximum_weekly_hours: "32",
          },
        ];
      if (text.includes("FROM shifts sh"))
        return [
          {
            id: "previous-night",
            employee_id: "E",
            location_id: "loc-2",
            date: "2026-10-04",
            start_time: "22:00",
            end_time: "04:00",
          },
        ];
      if (text.includes("FROM availability_exceptions"))
        return [
          {
            date: "2026-10-05",
            kind: "UNAVAILABLE",
            start_time: null,
            end_time: null,
          },
        ];
      if (text.includes("FROM weekly_availability_submissions"))
        return [{ week_start: "2026-10-05", uses_normal_availability: true }];
      if (text.includes("FROM weekly_availability_windows")) return [];
      if (text.includes("FROM availability_windows"))
        return [{ day_of_week: 1, start_time: "06:00", end_time: "18:00" }];
      if (text.includes("FROM time_off_requests")) return [];
      return [];
    });
    const context = await getShiftValidationContext({
      employeeId: "E",
      locationId: "loc-1",
      date: "2026-10-05",
      weekStart: "2026-09-28",
    });
    expect(context?.employee).toMatchObject({
      role: "LEAD",
      targetWeeklyHours: 24,
      maximumWeeklyHours: 32,
    });
    expect(context?.weeklyAvailability).toContainEqual(
      expect.objectContaining({
        weekStart: "2026-10-05",
        submitted: true,
        usesNormalAvailability: true,
      }),
    );
    expect(context?.availabilityExceptions).toEqual([
      {
        date: "2026-10-05",
        kind: "UNAVAILABLE",
        startTime: undefined,
        endTime: undefined,
      },
    ]);
    const shiftQuery = mocks.query.mock.calls.find(([text]) =>
      text.includes("FROM shifts sh"),
    );
    expect(shiftQuery?.[0]).not.toContain("s.week_start =");
    expect(shiftQuery?.[0]).toContain("s.status <> 'ARCHIVED'");
    expect(shiftQuery?.[0]).toContain("shift_callouts");
    // Rest rules may reach beyond the old week slice; query all retained employee work.
    expect(shiftQuery?.[1]).toEqual(["E"]);
    expect(context?.existingShifts).toContainEqual(expect.objectContaining({id:"previous-night",locationId:"loc-2",date:"2026-10-04"}));
  });
});
describe("target and maximum persistence", () => {
  it("reads distinct target and maximum values, defaulting only a missing maximum to 40", async () => {
    mocks.query.mockResolvedValue([
      {
        employee_id: "E",
        employee_name: "Sam",
        role: "LEAD",
        primary_location_id: "loc-1",
        target_weekly_hours: "24",
        maximum_weekly_hours: "32",
      },
    ]);
    expect((await listEmployeeHourTargets())[0]).toMatchObject({
      targetWeeklyHours: 24,
      maximumWeeklyHours: 32,
    });
  });
  it("saves target and maximum into the existing settings record", async () => {
    const sql = {
      query: async () => [{ id: 'northside', name: 'Northside Services', timeZone: 'America/New_York', active: true, updatedAt: 'version' }],
      transaction: rs.fn(async () => []),
    } as unknown as import('../notifications/types').SqlExecutor;
    await saveEmployeeHourTargets([
      { employeeId: "E", targetWeeklyHours: 24, maximumWeeklyHours: 40 },
    ], managementProof('M'), sql);
    const batch = rs.mocked(sql.transaction).mock.calls[0][0];
    const write = batch.find(s => s.text.includes('INSERT INTO employee_scheduling_settings'))!;
    expect(write.text).toContain('maximum_weekly_hours');
    // Existing callers send both fields. Both conflict-update flags must be true.
    expect(write.values).toEqual(['E', 24, 40, true, true]);
  });
});
describe("normal-based weekly submissions", () => {
  it("confirmation without changes persists submission metadata without inventing day overrides", async () => {
    mocks.query.mockResolvedValue([]);
    await replaceWeeklyAvailability(
      "E",
      "2026-10-05",
      [{ dayOfWeek: 1, startTime: "08:00", endTime: "16:00" }],
      [], managementProof('E', 'EMPLOYEE'),
    );
    expect(
      mocks.statements.some((s) => s.text.includes("uses_normal_availability")),
    ).toBe(true);
    expect(
      mocks.statements.filter((s) =>
        s.text.includes("INSERT INTO availability_exceptions"),
      ),
    ).toHaveLength(0);
    // The availability lock is taken before any write (a workspace read guard may precede it).
    const lock = mocks.statements.findIndex((s) => s.text.includes("pg_advisory_xact_lock"));
    const firstWrite = mocks.statements.findIndex((s) => /^\s*(INSERT|DELETE|UPDATE)\b/i.test(s.text));
    const firstRowLock = mocks.statements.findIndex((s) => /FROM (employees|weekly_availability_submissions)\b[\s\S]*FOR (SHARE|UPDATE)/.test(s.text));
    expect(lock).toBeGreaterThanOrEqual(0);
    // The availability lock comes before the employee/submission row locks and every write.
    expect(firstRowLock).toBeGreaterThan(lock);
    expect(firstWrite).toBeGreaterThan(lock);
    expect(
      mocks.statements.some(
        (s) =>
          s.text.includes("availability_deadline") && s.text.includes("1 /"),
      ),
    ).toBe(true);
  });
  it("unavailable all week writes seven dated full-day exceptions", async () => {
    mocks.query.mockResolvedValue([]);
    await replaceWeeklyAvailability("E", "2026-10-05", [], [], managementProof('E', 'EMPLOYEE'));
    const exceptions = mocks.statements.filter((s) =>
      s.text.includes("INSERT INTO availability_exceptions"),
    );
    expect(exceptions).toHaveLength(7);
    expect(
      exceptions.every(
        (s) => s.values.includes("UNAVAILABLE") && s.values.includes(null),
      ),
    ).toBe(true);
  });
  it("changes only the selected date, preserving other overrides", async () => {
    mocks.query.mockResolvedValue([]);
    await replaceWeeklyAvailability(
      "E",
      "2026-10-05",
      [{ dayOfWeek: 1, startTime: "10:00", endTime: "14:00" }],
      [1], managementProof('E', 'EMPLOYEE'),
    );
    const deletes = mocks.statements.filter((s) =>
      s.text.includes("DELETE FROM availability_exceptions"),
    );
    expect(deletes).toHaveLength(1);
    expect(deletes[0].values).toContain("2026-10-05");
    expect(
      mocks.statements.filter((s) =>
        s.text.includes("INSERT INTO availability_exceptions"),
      ),
    ).toHaveLength(1);
  });
  it("reads current normal hours for an unsubmitted week rather than stale seeded hours", async () => {
    mocks.query.mockImplementation(async (text: string) =>
      text.includes("FROM availability_windows")
        ? [{ day_of_week: 1, start_time: "08:00", end_time: "16:00" }]
        : text.includes("FROM weekly_availability_windows")
          ? [{ day_of_week: 1, start_time: "10:00", end_time: "12:00" }]
          : [],
    );
    expect(await listWeeklyAvailability("E", "2026-10-05")).toContainEqual(
      expect.objectContaining({
        dayOfWeek: 1,
        startTime: "08:00",
        endTime: "16:00",
      }),
    );
  });
  it("preserves legacy zero-window submitted weeks as unavailable", async () => {
    mocks.query.mockImplementation(async (text: string) =>
      text.includes("FROM availability_windows")
        ? [{ day_of_week: 1, start_time: "08:00", end_time: "16:00" }]
        : text.includes("FROM weekly_availability_submissions")
          ? [{ week_start: "2026-10-05", uses_normal_availability: false }]
          : [],
    );
    expect(await listWeeklyAvailability("E", "2026-10-05")).toEqual([]);
  });
});

it("a deadline failure during the transaction propagates as a locked submission", async () => {
  mocks.query.mockResolvedValue([]);
  mocks.transaction.mockRejectedValue({ code: "22012" });
  await expect(
    replaceWeeklyAvailability("E", "2026-10-05", [], [], managementProof('E', 'EMPLOYEE')),
  ).rejects.toThrow("Weekly availability is locked");
});

it("health reads Sunday carry-in work by business date rather than schedule ownership", async () => {
  mocks.query.mockResolvedValue([]);
  await listWeekShifts({ weekStart: "2026-10-05", byBusinessWorkweek: true });
  const [text, values] = mocks.query.mock.calls[0];
  expect(text).not.toContain("s.week_start =");
  expect(text).toContain("sh.end_time < sh.start_time");
  expect(values).toEqual(["2026-10-05", "2026-10-12", "2026-10-04"]);
});
it("the final deadline guard uses the current clock after the lock wait", async () => {
  mocks.query.mockResolvedValue([]);
  await replaceWeeklyAvailability("E", "2026-10-05", [], [], managementProof('E', 'EMPLOYEE'));
  expect(
    mocks.statements.find((statement) =>
      statement.text.includes("deadline_guard"),
    )?.text,
  ).toContain("availability_deadline < clock_timestamp()");
});
it("missing staffing configuration stays explicit instead of inventing staff or Lead", async () => {
  mocks.query.mockResolvedValue([
    {
      location_id: "loc-2",
      location_name: "FUEL – 110",
      minimum_staff_per_shift: null,
    },
  ]);
  await expect(listLocationStaffingSettings()).resolves.toEqual([{locationId:"loc-2",locationName:"FUEL – 110",minimumStaffPerShift:null,requiresDesignatedLead:null}]);
});

it("retries a stale legacy conversion after locking and preserves another saved day's override", async () => {
  let converted = false;
  mocks.query.mockImplementation(async (text: string) => {
    if (text.includes("FROM weekly_availability_submissions"))
      return [
        {
          week_start: "2026-10-05",
          uses_normal_availability: converted,
          submission_version: converted
            ? "2026-10-02T15:01:00.000Z"
            : "2026-10-02T15:00:00.000Z",
        },
      ];
    if (text.includes("FROM availability_exceptions"))
      return converted
        ? [
            {
              date: "2026-10-05",
              kind: "AVAILABLE",
              start_time: "10:00",
              end_time: "12:00",
            },
          ]
        : [];
    if (
      text.includes("FROM availability_windows") ||
      text.includes("FROM weekly_availability_windows")
    )
      return [
        {
          week_start: "2026-10-05",
          day_of_week: 1,
          start_time: "06:00",
          end_time: "18:00",
        },
        {
          week_start: "2026-10-05",
          day_of_week: 2,
          start_time: "06:00",
          end_time: "18:00",
        },
      ];
    return [];
  });
  mocks.transaction
    .mockImplementationOnce(async () => {
      converted = true;
      throw Object.assign(new Error('invalid input syntax for type integer: "availability_version_conflict"'), { code: "22P02" });
    })
    .mockResolvedValueOnce([]);
  await replaceWeeklyAvailability(
    "E",
    "2026-10-05",
    [
      { dayOfWeek: 1, startTime: "06:00", endTime: "18:00" },
      { dayOfWeek: 2, startTime: "10:00", endTime: "12:00" },
    ],
    [2], managementProof('E', 'EMPLOYEE'),
  );
  expect(mocks.transaction).toHaveBeenCalledTimes(2);
  const retryQueries = mocks.transaction.mock.calls[1][0] as Array<{
    text: string;
    values: unknown[];
  }>;
  expect(
    retryQueries.some((query) => query.text.includes("version_guard")),
  ).toBe(true);
  const deletes = retryQueries.filter((query) =>
    query.text.includes("DELETE FROM availability_exceptions"),
  );
  expect(deletes).toHaveLength(1);
  expect(deletes[0].values).toContain("2026-10-06");
  const inserts = retryQueries.filter((query) =>
    query.text.includes("INSERT INTO weekly_availability_windows"),
  );
  expect(
    inserts.some(
      (query) =>
        query.values.includes(1) &&
        query.values.includes("10:00") &&
        query.values.includes("12:00"),
    ),
  ).toBe(true);
});

it("repeated concurrent availability changes stop after bounded retries", async () => {
  mocks.query.mockResolvedValue([]);
  mocks.transaction.mockRejectedValue(Object.assign(new Error('invalid input syntax for type integer: "availability_version_conflict"'), { code: "22P02" }));
  await expect(
    replaceWeeklyAvailability("E", "2026-10-05", [], [], managementProof('E', 'EMPLOYEE')),
  ).rejects.toThrow("Availability changed while saving");
  expect(mocks.transaction).toHaveBeenCalledTimes(3);
});

describe('notification cancellation joins availability transactions', () => {
 it.each([undefined,'2026-10-06T12:00:00Z'])('deadline change/removal cancels superseded work atomically: %s', async deadlineIso => {
   mocks.query.mockImplementation((text:string,values:unknown[]) => text.includes('WITH cancelled AS') ? {text,values} : []);
   await setAvailabilityDeadline({proof:managementProof('M'),weekStart:'2026-10-05',deadlineIso,updatedBy:'M'});
   const batch = mocks.transaction.mock.calls[0][0];
   expect(batch).toEqual(expect.arrayContaining([expect.objectContaining({text:expect.stringContaining('UPDATE push_deliveries')})]));
   const cancellation = batch.find((s:{text?:string})=>s.text?.includes('WITH cancelled AS'));
   expect(cancellation.values).toEqual(['2026-10-05',null,deadlineIso ? '2026-10-06T12:00:00.000Z' : null]);
 });
 it('zero-hour submission cancels its reminder in the same transaction', async()=>{
   mocks.query.mockImplementation((text:string,values:unknown[]) => text.includes('WITH cancelled AS') ? {text,values} : []);
   await replaceWeeklyAvailability('E','2026-10-05',[],[], managementProof('E', 'EMPLOYEE'));
   const batch = mocks.transaction.mock.calls[0][0];
   expect(batch).toEqual(expect.arrayContaining([expect.objectContaining({text:expect.stringContaining('UPDATE push_deliveries'),values:['2026-10-05','E',null]})]));
 });
});

it('loads target workspace/location/active qualifications without erasing inactive assigned position', async () => {
 mocks.query.mockImplementation(async (text: string) => {
  if (text.includes('FROM employees e')) return [{active:true,role:'LEAD',position_ids:['b'],eligible_location_ids:['l']}];
  if (text.includes('FROM locations l')) return [{id:'l',workspace_id:'w',active:false,workspace_active:true,time_zone:'America/New_York',position_id:'b',position_name:'Barista',position_active:false,position_workspace_id:'w'}];
  return [];
 });
 const context=await getShiftValidationContext({employeeId:'e',locationId:'l',positionId:'b',date:'2026-10-05',weekStart:'2026-10-05'});
 expect(context).toMatchObject({workspace:{id:'w',active:true,timeZone:'America/New_York'},location:{id:'l',workspaceId:'w',active:false},position:{id:'b',active:false},employee:{positionIds:['b']}});
});
it('coverage reads retain named quotas including inactive catalog requirements', async () => {
 mocks.query.mockResolvedValue([{id:'window',location_id:'l',day_of_week:1,start_time:'08:00',end_time:'12:00',position_requirements:[{positionId:'b',quantity:2}]}]);
 expect((await listCoverageWindows())[0]).toMatchObject({positionRequirements:[{positionId:'b',quantity:2}]});
});

// Business-unit admission I/O only. Real current Company/restriction/lifecycle
// and rollback checks run in company-access-configuration/global-scheduling SQL.
// Keep the actual operationalScopeStatements assembly in each write batch.
rs.mock('@/lib/company-access/operational-scope.server', ()=>({...rstestOriginal1,assertOperationalAccess:async()=>({scope:{mode:'COMPANY',locationIds:[]},workspace:{id:'northside',name:'Northside Services',active:true,timeZone:'America/New_York',createdAt:'2030-01-01 00:00:00+00',updatedAt:'2030-01-01 00:00:00.123456+00'}})}));
