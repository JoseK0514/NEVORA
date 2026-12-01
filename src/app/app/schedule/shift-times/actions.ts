"use server";
import { revalidatePath } from "next/cache";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { MANAGER_ROLES } from "@/lib/auth/permissions";
import { isOperationalAuthorizationError } from "@/lib/company-access/operational-scope.server";
import { isManagementAuthorizationError } from "@/lib/data/management-session";
import { saveShiftTime, saveShiftTimes } from "@/lib/data/schedule-health";

export type ShiftTimeResult = { ok: true } | { ok: false; reason: "invalid" | "duplicate" | "access" | "failed" };

/** Shift times (Jose, Nov 29, 2026): save, edit or remove one shift time across its days in one transaction. */
export async function saveShiftTimeAction(input: {
  locationId: string; previous: { startTime: string; endTime: string } | null;
  startTime: string; endTime: string; people: number; days: number[];
}): Promise<ShiftTimeResult> {
  const proof = await requireSessionMutationProof();
  if (!MANAGER_ROLES.includes(proof.employee.role)) return { ok: false, reason: "access" };
  try {
    await saveShiftTime({
      locationId: String(input.locationId), previous: input.previous, startTime: String(input.startTime),
      endTime: String(input.endTime), minimumStaff: Number(input.people), days: Array.isArray(input.days) ? input.days.map(Number) : [],
      actorEmployeeId: proof.employee.id, proof,
    });
  } catch (error) {
    if (isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)) return { ok: false, reason: "access" };
    const message = error instanceof Error ? error.message : "";
    const code = (error as { code?: string } | null)?.code;
    if (message === "Enter a valid coverage period and staffing minimum.") return { ok: false, reason: "invalid" };
    if (code === "23505" || /duplicate key|unique/i.test(message)) return { ok: false, reason: "duplicate" };
    return { ok: false, reason: "failed" };
  }
  for (const path of ["/app/schedule/shift-times", "/app/schedule/settings", "/app/schedule"]) revalidatePath(path);
  return { ok: true };
}

/** One reviewed copy is one server mutation, so a failed row never leaves a partial location. */
export async function copyShiftTimesAction(input: {
  locationId: string; shifts: { startTime: string; endTime: string; people: number; days: number[] }[];
}): Promise<ShiftTimeResult> {
  const proof = await requireSessionMutationProof();
  if (!MANAGER_ROLES.includes(proof.employee.role)) return { ok: false, reason: "access" };
  try {
    if (!Array.isArray(input.shifts)) return { ok: false, reason: "invalid" };
    await saveShiftTimes({ locationId: String(input.locationId), actorEmployeeId: proof.employee.id, proof,
      shifts: input.shifts.map(shift => ({ startTime: String(shift.startTime), endTime: String(shift.endTime),
        minimumStaff: Number(shift.people), days: Array.isArray(shift.days) ? shift.days.map(Number) : [] })),
    });
  } catch (error) {
    if (isOperationalAuthorizationError(error) || isManagementAuthorizationError(error)) return { ok: false, reason: "access" };
    return { ok: false, reason: "failed" };
  }
  for (const path of ["/app/schedule/shift-times", "/app/schedule/settings", "/app/schedule"]) revalidatePath(path);
  return { ok: true };
}
