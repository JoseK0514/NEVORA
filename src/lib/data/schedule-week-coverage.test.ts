import { beforeEach, expect, it, rs } from "@rstest/core";
import { managementProof } from "../../test/fixtures/management";
import type { SqlExecutor } from "../notifications/types";
import { loadScheduleWeekCoverage } from "./manager-dashboard";

const reads = rs.hoisted(() => ({ shifts: rs.fn(), inbox: rs.fn() }));
rs.mock("./workspaces", () => ({
  getWorkspace: async () => ({id: "demo", timeZone: "America/Puerto_Rico"}),
  workspaceReadGuard: () => [{text: "workspace guard", values: []}],
}));
rs.mock("./schedules", () => ({listWeekShifts: reads.shifts}));
rs.mock("./requests", () => ({listPendingTimeOffRequests: reads.inbox}));
rs.mock("./positions", () => ({listPositions: async () => []}));
rs.mock("./schedule-health", () => ({
  listLocationStaffingSettings: async () => [{locationId: "north", locationName: "North", minimumStaffPerShift: 1, requiresDesignatedLead: false}],
  listEmployeeHourTargets: async () => [],
  listCoverageWindows: async () => [{locationId:"north", dayOfWeek:1, startTime:"09:00", endTime:"10:00", positionRequirements:[]}],
}));

const proof = managementProof("owner", "OWNER");
const week = "2026-10-05";
beforeEach(() => { reads.shifts.mockReset().mockResolvedValue([]); reads.inbox.mockClear(); });

it("reads coverage for the business week, including the repair destination and location minutes, between both authority checks", async () => {
  const transaction = rs.fn<SqlExecutor["transaction"]>().mockResolvedValue([]);
  const result = await loadScheduleWeekCoverage(week, proof, {transaction, query: rs.fn()});
  expect(reads.shifts.mock.calls).toEqual([[{weekStart:week, byBusinessWorkweek:true}]]);
  expect(reads.inbox).not.toHaveBeenCalled();
  expect(transaction).toHaveBeenCalledTimes(2);
  expect(transaction.mock.calls[1][0]).toEqual(transaction.mock.calls[0][0]);
  expect(result.gaps).toHaveLength(1);
  const link = new URL(result.gaps[0].href, "https://nevora.invalid");
  expect(link.pathname).toBe("/app/schedule/coverage");
  expect(link.searchParams.get("locationId")).toBe("north");
  expect(link.searchParams.get("date")).toBe(week);
  expect(result.coverageMinutes.all.staffing).toMatchObject({required:60, covered:0});
  expect(result.coverageMinutes.byLocation.north).toEqual(result.coverageMinutes.all);
});

it("keeps denied reads out and withholds results when authority changes during the read", async () => {
  const denied = Error("management_authorization");
  const transaction = rs.fn<SqlExecutor["transaction"]>().mockRejectedValue(denied);
  const executor = {transaction, query: rs.fn()};
  await expect(loadScheduleWeekCoverage(week, proof, executor)).rejects.toThrow(denied.message);
  expect(reads.shifts).not.toHaveBeenCalled();
  transaction.mockResolvedValueOnce([]);
  await expect(loadScheduleWeekCoverage(week, proof, executor)).rejects.toThrow(denied.message);
  expect(reads.shifts).toHaveBeenCalledOnce();
});
