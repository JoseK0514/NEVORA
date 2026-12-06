"use server";
import { scheduleWords } from "./schedule-copy";

import { availabilityReturnHref } from '@/lib/scheduling/availability-return';

import { publishPlanningDate, publishReviewLocation, rosterHref, rosterReturnHref, schedulePublishHref, withRosterReturn } from "@/lib/scheduling/roster-return";
import { PublicationLocationMoveError } from "@/lib/scheduling/pending-changes";
import { rememberScheduleReceipt } from "@/lib/scheduling/route-receipt.server";
import { hoursReturnHref } from "@/lib/scheduling/team-hours";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { assertWorkforcePermission } from "@/lib/workforce/authority.server";
import {previewBuildWeek,saveBuildWeek} from "@/lib/data/build-week.server";
import { getSchedulePublishReadiness } from "@/lib/data/schedule-publication-review";

import { getWorkspace, WorkspaceConcurrencyError } from "@/lib/data/workspaces";
import { localDateTimeToInstant, shiftBoundaryInstants } from "@/lib/business-time";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canCreateAssignedShiftBatch, MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { addDays, isDateInWeek, isValidWeekStart } from "@/lib/date-utils";
import { setAvailabilityDeadline } from "@/lib/data/week-settings";
import { publishScheduleChanges, publishScheduleWithRevision } from "@/lib/data/publication-revisions";
import {
  deleteShift,
  createCoverageRepairShift,
  getShiftForManagement,
  getShiftValidationContext,
  insertShiftAtLocation,
  insertManualShifts,
  listScheduleStatuses,
  updateShift,
} from "@/lib/data/schedules";
import { executeScheduleCopy } from "@/lib/data/schedule-copy";
import { prepareExchangeContext } from "@/lib/scheduling/exchange-validation";
import { scheduleCopy } from "@/components/schedule-copy";
import { accessCopy } from "@/components/company-access/access-copy";
import { shiftFormEntry } from "@/lib/scheduling/shift-form-entry";
import { RECEIPT_WORDS } from "@/components/copy-receipt-copy";
import { validateShift } from "@/lib/scheduling/validate-shift";
import {ShiftReviewConflictError,requireShiftReview} from '@/lib/data/shift-review';
import { ManualAssignmentConflictError } from "@/lib/data/manual-assignment-validation";
import {assertOperationalAccess,assertOriginalOperationalAccess,isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';
import {isManagementAuthorizationError} from '@/lib/data/management-session';
import {readOperationalShiftEditor} from '@/lib/company-access/operational-read.server';
import { coverageRepairUrl, CoverageRepairConflictError } from "@/lib/scheduling/coverage-repair";
import { OpenShiftOwnerConfirmationError } from "@/lib/scheduling/open-shifts";

function scheduleUrl(weekStart: string, suffix = "") {
  return `/app/schedule?week=${encodeURIComponent(weekStart)}${suffix}`;
}

function returnToHoursReview(form: FormData, warning?: string) {
  const href = hoursReturnHref(form.get("hoursReturn"));
  if (href) {
    revalidatePath("/app");
    redirect(warning ? `${href}&warning=${encodeURIComponent(warning)}` : href);
  }
}

/** A roster edit returns to its original view. Other entry points target the affected shift. */
function shiftReturnUrl(form: FormData, shift: { weekStart: string; locationId: string; date: string; employeeId: string }, suffix = "") {
  const origin = rosterReturnHref(form.get("rosterReturn"));
  if (origin) return origin + suffix;
  return `${scheduleUrl(shift.weekStart, `&location=${encodeURIComponent(shift.locationId)}&day=${encodeURIComponent(shift.date)}${suffix}`)}#schedule-employee-${encodeURIComponent(shift.employeeId)}`;
}

const accessError=()=>({error:'You don’t have access to make this change here. Reload to see your current access, or ask the Owner.',issueCode:'ACCESS_DENIED'});
const shiftConflict=()=>({error:new ShiftReviewConflictError().message,issueCode:'SHIFT_REVIEW_CONFLICT'});
const denied=(error:unknown)=>isOperationalAuthorizationError(error)||isManagementAuthorizationError(error);
/** Re-check the original scope after awaited work; a role alone cannot prove unchanged access. */
async function currentAdmission(proof:Awaited<ReturnType<typeof requireSessionMutationProof>>,original:Awaited<ReturnType<typeof assertOperationalAccess>>){
 try{await assertOriginalOperationalAccess(proof,original);return true;}
 catch(error){if(denied(error))return false;throw error;}
}


async function currentPublicationAdmission(
  proof: Awaited<ReturnType<typeof requireSessionMutationProof>>,
  original: Awaited<ReturnType<typeof assertWorkforcePermission>>,
  locationIds: string[] | null,
) {
  try {
    await assertWorkforcePermission(proof, 'PUBLISH_SCHEDULE', locationIds, undefined, original);
    return true;
  } catch (error) {
    if (denied(error)) return false;
    throw error;
  }
}

async function createShiftBatch(form: FormData, proof: Awaited<ReturnType<typeof requireSessionMutationProof>>) {
  if (proof.employee.role !== "OWNER" || form.has("coverageRepairReview")) return accessError();
  const lang = form.get("batchLanguage") === "es" ? "es" : "en";
  const words = scheduleCopy(lang).shiftForm;
  const route = accessCopy(lang).route;
  // Spanish: the editor's sentence for the rule, else the copy receipt's short reason for it, else a create-specific line
  // (QA on e7938e7a: OUTSIDE_AVAILABILITY and MAX_WEEKLY_HOURS fell back to "No se pudo actualizar el turno").
  const skips: Record<string, string | undefined> = RECEIPT_WORDS[lang].skips;
  const reason = (issue: { code: string; message: string }) => {
    if (issue.code === "SHIFT_OVERLAP") return words.overlap;
    if (issue.code === "AVAILABILITY_HOURS_MISSING") return words.missingHours;
    if (issue.code === "OUTSIDE_AVAILABILITY") return words.outsideUsualHours;
    return lang === "en" ? issue.message : route.editor[issue.code] ?? skips[issue.code] ?? words.notSaved;
  };
  const weekStart = String(form.get("weekStart") ?? "");
  const count = Number(form.get("shiftCount"));
  const dates = [...form.keys()].filter(key => key === "date" || /^shift-\d+-date$/.test(key));
  if (count !== dates.length || count < 2 || !isValidWeekStart(weekStart)) {
    return { error: words.invalidBatch };
  }
  const shifts = Array.from({ length: count }, (_, i) => shiftFormEntry(form, i));
  let warningCode: string | undefined;
  try {
    const admission = await assertOperationalAccess(proof, { kind: "COMPANY" });
    for (const [i, shift] of shifts.entries()) {
      if (!shift.employeeId || !shift.locationId || !isDateInWeek(shift.date, weekStart)) {
        return { error: `${words.shiftNumber(i + 1)} · ${words.missingFields}` };
      }
      try { shiftBoundaryInstants(shift, admission.workspace.timeZone); }
      catch { return { error: `${words.shiftNumber(i + 1)} · ${words.invalidTimes}` }; }
    }
    // Dates share the same weekly rules. Include next Monday for overnight Sunday shifts.
    const contexts = new Map<string, Awaited<ReturnType<typeof getShiftValidationContext>>>();
    for (const [i, shift] of shifts.entries()) {
      const key = JSON.stringify([shift.employeeId, shift.locationId, shift.positionId]);
      if (!contexts.has(key)) {
        contexts.set(key, await getShiftValidationContext({ ...shift, weekStart, date: weekStart, endDate: addDays(weekStart, 7) }));
      }
      const context = contexts.get(key);
      let problem: { error: string; issueCode?: string; issueRow?: number } | undefined;
      if (!context) problem = { error: `${words.shiftNumber(i + 1)} · ${words.unavailableAssignment}` };
      else {
        const others = shifts.filter((other, j) => i !== j && other.employeeId === shift.employeeId);
        const validation = validateShift({ ...context, candidate: shift, mode: "MANAGER_SCHEDULE",
          existingShifts: [...context.existingShifts, ...others] });
        const blocking = validation.blockers[0];
        if (blocking) problem = { error: `${words.shiftNumber(i + 1)} (${shift.date}) · ${reason(blocking)}`, issueCode: blocking.code, issueRow: i };
        warningCode ??= validation.warnings[0]?.code;
      }
      if (problem) return await currentAdmission(proof, admission) ? problem : accessError();
    }
    if (!await currentAdmission(proof, admission)) return accessError();
    try {
      await insertManualShifts({ proof, actorEmployeeId: proof.employee.id, weekStart }, shifts);
    } catch (error) {
      if (error instanceof ManualAssignmentConflictError) {
        return await currentAdmission(proof, admission) ? { error: reason(error), issueCode: error.code } : accessError();
      }
      throw error;
    }
    if (!await currentAdmission(proof, admission)) return accessError();
  } catch (error) {
    if (denied(error)) return accessError();
    throw error;
  }
  revalidatePath("/app/schedule");
  returnToHoursReview(form, warningCode);
  redirect(await rememberScheduleReceipt(proof, (rosterReturnHref(form.get("rosterReturn")) ?? scheduleUrl(weekStart)) + (warningCode ? `&warning=${encodeURIComponent(warningCode)}` : "")));
}

function shiftAssignmentFields(form: FormData, weekStart: string) {
  return {
    weekStart,
    employeeId: String(form.get("employeeId") ?? "").trim().toUpperCase(),
    locationId: String(form.get("locationId") ?? ""),
    date: String(form.get("date") ?? ""),
    startTime: String(form.get("startTime") ?? ""),
    endTime: String(form.get("endTime") ?? ""),
    notes: String(form.get("notes") ?? "").trim(),
    positionId: form.has("positionId") ? String(form.get("positionId") ?? "").trim() || null : undefined,
    isDesignatedLead: form.get("isDesignatedLead") === "on",
  };
}

type ShiftAssignmentWrite = { saved: true; shiftId: string; warning?: string } | { error: string; issueCode?: string };

async function saveShiftAssignment(
  input: ReturnType<typeof shiftAssignmentFields>,
  proof: Awaited<ReturnType<typeof requireSessionMutationProof>>,
  actorEmployeeId: string,
): Promise<ShiftAssignmentWrite> {
  const { weekStart, employeeId, locationId, date, startTime, endTime, notes, positionId, isDesignatedLead } = input;
  let admission:Awaited<ReturnType<typeof assertOperationalAccess>>;
  try{admission=await assertOperationalAccess(proof,{kind:'LOCATIONS',locationIds:[locationId]});}
  catch(error){if(denied(error))return accessError();throw error;}
  const company=admission.scope.mode==='COMPANY';

  if (
    !weekStart ||
    !employeeId ||
    !locationId ||
    !date ||
    !startTime ||
    !endTime ||
    !isDateInWeek(date, weekStart)
  ) {
    return { error: accessCopy("en").route.schedule.INVALID_SHIFT, issueCode: "INVALID_SHIFT" };
  }

  const workspace = await getWorkspace();
  try { shiftBoundaryInstants({ date, startTime, endTime }, workspace.timeZone); }
  catch { return { error: scheduleCopy("en").shiftForm.invalidTimes, issueCode: "INVALID_SHIFT_TIMES" }; }

  // Restricted forms may select only the minimal current editor options. The
  // complete canonical rule source remains server-private inside the writer.
  if(!company){
    const editor=await readOperationalShiftEditor(proof,{weekStart,locationId});
    if(editor.state!=='ready'||editor.data.saveAvailability!=='available'
      ||!editor.data.employeeOptions.some(e=>e.id===employeeId)
      ||(positionId&&!editor.data.positionOptions.some(p=>p.id===positionId)))return accessError();
  }
  let validation:ReturnType<typeof validateShift>|undefined;
  if(company){
    const context=await getShiftValidationContext({employeeId,locationId,positionId:positionId||undefined,date,weekStart});
    if(!context){if(!await currentAdmission(proof,admission))return accessError();return { error: accessCopy("en").route.schedule.EMPLOYEE_NOT_FOUND, issueCode: "EMPLOYEE_NOT_FOUND" };}
    validation=validateShift({candidate:{employeeId,locationId,positionId:positionId||undefined,date,startTime,endTime,isDesignatedLead},...context,mode:'MANAGER_SCHEDULE'});
    const blocking=validation.issues.find(issue=>issue.severity==='error');
    if(!await currentAdmission(proof,admission))return accessError();
    if(blocking)return {error:blocking.message,issueCode:blocking.code};
  }
  let shiftId: string;
  try{
    shiftId = await insertShiftAtLocation({actorEmployeeId,proof,locationId,weekStart,employeeId,date,startTime,endTime,notes:notes||undefined,positionId,isDesignatedLead});
  }catch(error){
    if(denied(error))return accessError();
    if(error instanceof ManualAssignmentConflictError){if(company&&!await currentAdmission(proof,admission))return accessError();return company?{error:error.message,issueCode:error.code}:{error:'Assignment is unavailable. Reload and try again.',issueCode:'SOURCE_CHANGED'};}
    throw error;
  }

  if(company&&!await currentAdmission(proof,admission))return accessError();
  return { saved: true, shiftId, warning: validation?.issues.find(issue => issue.severity === "warning")?.code };
}

/** The open-seat sheet stays on Schedule and shows its own receipt after the shared writer commits. */
export async function assignCoverSeatAction(formData: FormData) {
  const session = await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();
  const input = shiftAssignmentFields(formData, String(formData.get("weekStart") ?? ""));
  const result = await saveShiftAssignment(input, proof, session.id);
  if ("saved" in result) revalidatePath("/app/schedule");
  return result;
}

/**
 * Converts the manager form into a validated assignment in workspace local time.
 * UI validation gives actionable issues; the data writer must also revalidate
 * current authority and assignment facts when committing. Errors may return to
 * the form, while committed saves revalidate and redirect to the affected row.
 */
export async function createShiftAction(formData: FormData) {
  const session = await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();

  const weekStart = String(formData.get("weekStart") ?? "");
  if (formData.has("shiftCount")) {
    if (!canCreateAssignedShiftBatch(session.role) || session.id !== proof.employee.id) return accessError();
    return createShiftBatch(formData, proof);
  }
  const operationId=formData.get("unassignedOperationId");
  if (typeof operationId==="string"&&!formData.has("coverageRepairReview")&&!formData.has("hoursReturn")) {
    const {locationId,date,startTime,endTime,positionId}=shiftFormEntry(formData,0);
    const rows=[{locationId,date,startTime,endTime,positionId:positionId??null,people:1}];
    const lang=formData.get("unassignedLanguage")==="es"?"es":"en";
    try {
      const review=await previewBuildWeek(proof,weekStart,rows);
      if (review.problems.length) return {error:lang==="es"?"Revisa la localidad, la fecha y las horas del turno.":"Check the shift’s location, date and hours."};
      await saveBuildWeek(proof,weekStart,rows,review.version,operationId,undefined,"add-one");
    } catch(error) {
      if (denied(error)) return accessError();
      const message=error instanceof Error?error.message:"";
      if (message==='BUILD_WEEK_LIMIT')
        return {error:lang==="es"?"Ya hay 40 espacios disponibles para esa localidad, fecha, puesto y horario. Reduce los espacios existentes antes de añadir otro.":"There are already 40 open spots for this location, date, position and time. Reduce the existing spots before adding another."};
      if (/build_week_changed|BUILD_WEEK_CHANGED|INVALID_WEEK_PLAN/.test(message))
        return {error:lang==="es"?"Revisa los datos del turno y vuelve a guardar.":"Check the shift details and save again."};
      throw error;
    }
    revalidatePath("/app/schedule");
    redirect(rosterReturnHref(formData.get("rosterReturn")) ??
      "/app/schedule?"+new URLSearchParams({week:weekStart,location:locationId,day:date}));
  }
  const assignment = shiftAssignmentFields(formData, weekStart);
  const { employeeId, locationId, date, startTime, endTime, positionId, isDesignatedLead } = assignment;

  if (formData.has('coverageRepairReview')) {
    let admission: Awaited<ReturnType<typeof assertOperationalAccess>>;
    try { admission=await assertOperationalAccess(proof,{kind:'LOCATIONS',locationIds:[locationId]}); }
    catch(error){if(denied(error))return accessError();throw error;}
    let saved;
    try {
      saved = await createCoverageRepairShift({ review: String(formData.get('coverageRepairReview') ?? ''),
        weekStart, employeeId, locationId, date, startTime, endTime, positionId, isDesignatedLead, publicationConsent: formData.get('publicationConsent') === 'on', actorEmployeeId: session.id, proof });
    } catch (error) {
      if(denied(error))return accessError();
      if (error instanceof CoverageRepairConflictError || error instanceof ManualAssignmentConflictError){if(!await currentAdmission(proof,admission))return accessError();return {error:error.message,issueCode:error.code};}
      throw error;
    }
    if(!await currentAdmission(proof,admission))return accessError();
    revalidatePath('/app/schedule');
    redirect(withRosterReturn(`${coverageRepairUrl(saved.locator, true)}&saved=1`, rosterReturnHref(formData.get("rosterReturn"))));
  }

  const write = await saveShiftAssignment(assignment, proof, session.id);
  if ("error" in write) {
    if (write.issueCode === "INVALID_SHIFT" || write.issueCode === "INVALID_SHIFT_TIMES") {
      redirect(scheduleUrl(weekStart || date, "&error=INVALID_SHIFT"));
    }
    if (write.issueCode === "EMPLOYEE_NOT_FOUND") redirect(scheduleUrl(weekStart, "&error=EMPLOYEE_NOT_FOUND"));
    return write;
  }
  revalidatePath("/app/schedule");
  returnToHoursReview(formData, write.warning);
  redirect(await rememberScheduleReceipt(proof, shiftReturnUrl(formData, { weekStart, locationId, date, employeeId },
    write.warning ? `&warning=${encodeURIComponent(write.warning)}` : "")));
}

/**
 * Publishes one location/week through the revision writer. Warning confirmation
 * is a review step, not a bypass of transactional publication guards. Re-check
 * original company access after reads/writes before exposing their result.
 */
export async function publishScheduleAction(formData: FormData) {
  const session = await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();
  const weekStart = String(formData.get("weekStart") ?? "");
  const [location, ...extraLocations] = formData.getAll("locationId");
  if (extraLocations.length) redirect("/app/schedule?error=INVALID_PUBLISH");
  const locationId = typeof location === "string" ? location : "";
  const confirmWarnings = formData.get("confirmWarnings") === "yes";
  let admission:Awaited<ReturnType<typeof assertOperationalAccess>>;
  try{admission=await assertWorkforcePermission(proof,'PUBLISH_SCHEDULE',locationId?[locationId]:null);}catch(error){if(denied(error))redirect('/app/schedule?error=ACCESS_DENIED');throw error;}

  if (!isValidWeekStart(weekStart) || !locationId) {
    redirect("/app/schedule?error=INVALID_PUBLISH");
  }

  if (!confirmWarnings) {
    const scopedReview = admission.scope.mode === "LOCATIONS" || (session.role === "MANAGER" && formData.get("from") === "publish");
    const readiness = await getSchedulePublishReadiness(weekStart, locationId, scopedReview);
    if(!await currentPublicationAdmission(proof,admission,locationId?[locationId]:null))redirect('/app/schedule?error=ACCESS_DENIED');
    if (readiness.hasWarnings) {
      if (scopedReview) {
        redirect(`/app/schedule/publish?week=${encodeURIComponent(weekStart)}&review=1&location=${encodeURIComponent(locationId)}#publish-review`);
      }
      redirect(
        scheduleUrl(
          weekStart,
          `&location=${encodeURIComponent(locationId)}&publishCheck=${encodeURIComponent(locationId)}`,
        ),
      );
    }
  }

  let published:boolean;
  try{({published}=await publishScheduleWithRevision({locationId,weekStart,managerId:session.id,proof}));}
  catch(error){
    if(denied(error))redirect('/app/schedule?error=ACCESS_DENIED');
    if(error instanceof ManualAssignmentConflictError || error instanceof OpenShiftOwnerConfirmationError){
      if(!await currentPublicationAdmission(proof,admission,[locationId]))redirect('/app/schedule?error=ACCESS_DENIED');
      const code=error instanceof OpenShiftOwnerConfirmationError?"OWNER_CONFIRMATION_REQUIRED":error.code;
      redirect(scheduleUrl(weekStart,`&error=${encodeURIComponent(code)}`));
    }
    throw error;
  }
  if(!await currentPublicationAdmission(proof,admission,locationId?[locationId]:null))redirect('/app/schedule?error=ACCESS_DENIED');

  revalidatePath("/app/schedule");
  redirect(
    scheduleUrl(
      weekStart,
      `&location=${encodeURIComponent(locationId)}${published
        ? `&published=${encodeURIComponent(locationId)}`
        : "&error=NO_SCHEDULE"}`,
    ),
  );
}

/**
 * Publish changes: publishes every held edit in the week (all locations, one
 * revision, one notification set). Keeps the publish warning review: unless the
 * Owner confirmed, any published location with readiness warnings returns to
 * the schedule with publishChangesCheck set. Form fields: weekStart, and
 * confirmWarnings=yes after review. Redirects with changesPublished=1, or
 * error=NO_PENDING_CHANGES when nothing was waiting.
 */
export async function publishScheduleChangesAction(formData: FormData) {
  const session = await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();
  const weekStart = String(formData.get("weekStart") ?? "");
  const [location, ...extraLocations] = formData.getAll("locationId");
  const returnTo = rosterReturnHref(formData.get("rosterReturn"));
  const rosterLocation = publishReviewLocation(returnTo);
  const locationId = typeof location === "string" ? location : "";
  if (!isValidWeekStart(weekStart) || extraLocations.length || (rosterLocation && locationId !== rosterLocation)) {
    redirect("/app/schedule?error=INVALID_PUBLISH");
  }
  const context = { returnTo, location: locationId || undefined, planningDate: publishPlanningDate(weekStart, formData.get("planningDate")) };
  const confirmWarnings = formData.get("confirmWarnings") === "yes";
  let admission:Awaited<ReturnType<typeof assertOperationalAccess>>;
  try{admission=await assertWorkforcePermission(proof,'PUBLISH_SCHEDULE',locationId?[locationId]:null);}catch(error){if(denied(error))redirect('/app/schedule?error=ACCESS_DENIED');throw error;}

  if (!confirmWarnings) {
    const locationIds = locationId ? [locationId] : (await listScheduleStatuses(weekStart)).filter(s => s.status === "PUBLISHED").map(s => s.locationId);
    const readiness = await Promise.all(locationIds.map(id => getSchedulePublishReadiness(weekStart, id, admission.scope.mode === "LOCATIONS")));
    if(!await currentPublicationAdmission(proof,admission,locationId?[locationId]:null))redirect('/app/schedule?error=ACCESS_DENIED');
    // Release 1: the warnings are reviewed on Build and publish, where "Publish changes anyway" confirms.
    if (readiness.some(r => r.hasWarnings)) redirect(schedulePublishHref(weekStart, { ...context, review: "changes" }));
  }

  let published:boolean;
  try{({published}=await publishScheduleChanges({weekStart,managerId:session.id,proof,...(locationId?{locationId}:{}),...(rosterLocation?{strictLocation:true}:{})}));}
  catch(error){
    if(denied(error))redirect('/app/schedule?error=ACCESS_DENIED');
    if(error instanceof ManualAssignmentConflictError || error instanceof PublicationLocationMoveError || error instanceof OpenShiftOwnerConfirmationError){
      if(!await currentPublicationAdmission(proof,admission,locationId?[locationId]:null))redirect('/app/schedule?error=ACCESS_DENIED');
      if(error instanceof PublicationLocationMoveError)redirect(schedulePublishHref(weekStart,{...context,check:"locations"}));
      if(error instanceof OpenShiftOwnerConfirmationError)redirect(`${returnTo??scheduleUrl(weekStart)}&error=OWNER_CONFIRMATION_REQUIRED`);
      redirect(`${returnTo??scheduleUrl(weekStart)}&error=${encodeURIComponent(error.code)}`);
    }
    throw error;
  }
  if(!await currentPublicationAdmission(proof,admission,locationId?[locationId]:null))redirect('/app/schedule?error=ACCESS_DENIED');

  revalidatePath("/app/schedule");
  redirect(await rememberScheduleReceipt(proof, `${returnTo??scheduleUrl(weekStart)}${published ? "&changesPublished=1" : "&error=NO_PENDING_CHANGES"}`));
}

/**
 * Edits a shift using the current operational editor projection. Company-scoped
 * edits also run detailed validation; limited scopes use only admitted options.
 * An absent position field preserves the old position, whereas an empty field
 * explicitly clears it. Persistence owns the final concurrent-source check.
 */
export async function updateShiftAction(formData: FormData) {
  const session = await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();

  const shiftId = String(formData.get("shiftId") ?? "");
  const expectedReviewVersion=String(formData.get("expectedReviewVersion")??"");
  const employeeId = String(formData.get("employeeId") ?? "").trim().toUpperCase();
  const date = String(formData.get("date") ?? "");
  const startTime = String(formData.get("startTime") ?? "");
  const endTime = String(formData.get("endTime") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  const positionId = formData.has("positionId") ? String(formData.get("positionId") ?? "").trim() || null : undefined;
  const isDesignatedLead = formData.get("isDesignatedLead") === "on";

  let admission:Awaited<ReturnType<typeof assertOperationalAccess>>;
  try{admission=await assertOperationalAccess(proof,undefined);}
  catch(error){if(denied(error))return accessError();throw error;}
  const company=admission.scope.mode==='COMPANY';
  const editor=await readOperationalShiftEditor(proof,{shiftId});
  if(company&&!await currentAdmission(proof,admission))return accessError();
  if(editor.state!=='ready'||editor.data.saveAvailability!=='available')return accessError();
  try{requireShiftReview(expectedReviewVersion);}catch{return shiftConflict();}
  if(editor.data.shift?.reviewVersion!==expectedReviewVersion)return shiftConflict();
  const existing=company?await getShiftForManagement(shiftId):editor.data.shift;
  if(company&&!await currentAdmission(proof,admission))return accessError();
  if(!existing||!employeeId||!date||!startTime||!endTime||!isDateInWeek(date,existing.weekStart))redirect('/app/schedule?error=INVALID_SHIFT');
  const locations = formData.getAll("locationId");
  const locationId = locations.length === 0 ? existing.locationId : locations[0];
  if (locations.length > 1 || typeof locationId !== "string" || !locationId) return accessError();
  const moved = locationId !== existing.locationId;
  if (moved && (!company || session.role !== "OWNER")) return accessError();
  if(!company&&(!editor.data.employeeOptions.some(e=>e.id===employeeId)||(positionId&&!editor.data.positionOptions.some(p=>p.id===positionId))))return accessError();
  const workspace=await getWorkspace();
  try{shiftBoundaryInstants({date,startTime,endTime},workspace.timeZone);}
  catch{redirect(`/app/schedule/edit?shiftId=${encodeURIComponent(shiftId)}&error=INVALID_SHIFT`);}
  let validation:ReturnType<typeof validateShift>|undefined;
  if(company){
    const context=await getShiftValidationContext({employeeId,locationId,positionId:positionId===undefined?existing.positionId:positionId||undefined,date,weekStart:existing.weekStart});
    if(!context){if(!await currentAdmission(proof,admission))return accessError();redirect(scheduleUrl(existing.weekStart,'&error=EMPLOYEE_NOT_FOUND'));}
    const adjusted=employeeId===existing.employeeId?prepareExchangeContext(context,existing):context;
    validation=validateShift({candidate:{employeeId,locationId,positionId:positionId===undefined?existing.positionId:positionId||undefined,date,startTime,endTime,isDesignatedLead},...adjusted,mode:'MANAGER_SCHEDULE'});
    const blocking=validation.issues.find(issue=>issue.severity==='error');
    if(!await currentAdmission(proof,admission))return accessError();
    if(blocking)return {error:blocking.message,issueCode:blocking.code};
  }

  let updated: boolean;
  try {
    updated = await updateShift({
      actorEmployeeId: session.id,
      proof,
      shiftId,
      expectedReviewVersion,
      employeeId,
      date,
      startTime,
      endTime,
      notes: notes || undefined,
      positionId,
      isDesignatedLead,
      ...(moved ? { locationId } : {}),
    });
  } catch (error) {
    if(denied(error))return accessError();
    if(error instanceof ShiftReviewConflictError){if(!await currentAdmission(proof,admission))return accessError();return shiftConflict();}
    if(error instanceof PublicationLocationMoveError){
      if(!await currentAdmission(proof,admission))return accessError();
      return {error:"Publish the current week before moving this shift to another location.",issueCode:"MOVE_NEEDS_PUBLICATION"};
    }
    if(error instanceof ManualAssignmentConflictError){if(company&&!await currentAdmission(proof,admission))return accessError();return company?{error:error.message,issueCode:error.code}:{error:'Assignment is unavailable. Reload and try again.',issueCode:'SOURCE_CHANGED'};}
    throw error;
  }

  if(company&&!await currentAdmission(proof,admission))return accessError();
  if (!updated) {
    redirect(scheduleUrl(existing.weekStart, "&error=INVALID_SHIFT"));
  }

  revalidatePath("/app/schedule");
  const warning = validation?.issues.find((issue) => issue.severity === "warning");

  returnToHoursReview(formData, warning?.code);
  const origin = rosterReturnHref(formData.get("rosterReturn"));
  if (moved && publishReviewLocation(origin)) {
    const query = new URLSearchParams(origin?.split("?")[1]);
    formData.set("rosterReturn", rosterHref(existing.weekStart, locationId, query.get("day") ? date : undefined,
      query.get("by") === "person", publishPlanningDate(existing.weekStart, query.get("planningDate"))));
  }
  redirect(
    await rememberScheduleReceipt(proof, shiftReturnUrl(formData,
      { weekStart: existing.weekStart, locationId, date, employeeId },
      `&updated=1${warning ? `&warning=${encodeURIComponent(warning.code)}` : ""}`,
    )),
  );
}

/** Uses the scoped editor before deletion; retained exchange history can refuse the write. */
export async function deleteShiftAction(formData: FormData) {
  await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();
  const shiftId = String(formData.get("shiftId") ?? "");
  const expectedReviewVersion=String(formData.get("expectedReviewVersion")??"");
  let admission:Awaited<ReturnType<typeof assertOperationalAccess>>;
  try{admission=await assertOperationalAccess(proof,undefined);}catch(error){if(denied(error))redirect('/app/schedule?error=ACCESS_DENIED');throw error;}
  const editor=await readOperationalShiftEditor(proof,{shiftId});
  if(!await currentAdmission(proof,admission))redirect('/app/schedule?error=ACCESS_DENIED');
  // Missing and out-of-scope shifts deliberately share the same private refusal.
  // Keep the reviewed draft mounted; a redirect would discard recovery after a
  // concurrent deletion or a lost successful delete response.
  if(editor.state!=='ready'||editor.data.saveAvailability!=='available'||!editor.data.shift)return accessError();
  const existing=editor.data.shift;
  try{requireShiftReview(expectedReviewVersion);}catch{return shiftConflict();}
  if(existing.reviewVersion!==expectedReviewVersion)return shiftConflict();
  let deleted:boolean;
  try{deleted=await deleteShift(shiftId,proof,undefined,expectedReviewVersion);}
  catch(error){if(denied(error))redirect('/app/schedule?error=ACCESS_DENIED');if(error instanceof ShiftReviewConflictError){if(!await currentAdmission(proof,admission))return accessError();return shiftConflict();}throw error;}

  if(!await currentAdmission(proof,admission))redirect('/app/schedule?error=ACCESS_DENIED');
  if (!deleted) {
    redirect(
      scheduleUrl(existing.weekStart, "&error=SHIFT_HAS_EXCHANGE_HISTORY"),
    );
  }

  revalidatePath("/app/schedule");
  returnToHoursReview(formData);
  redirect(await rememberScheduleReceipt(proof, shiftReturnUrl(formData, existing, "&deleted=1")));
}

/** Copies through the receipt-based service; retries must reuse the submitted operationId. */
export async function copyPreviousWeekAction(formData: FormData) {
 await requireRoles(MANAGER_ROLES);
 const proof=await requireSessionMutationProof();
 try{await assertOperationalAccess(proof,{kind:'COMPANY'});}catch(error){if(denied(error))redirect('/app/schedule?error=ACCESS_DENIED');throw error;}
 const receipt=await executeScheduleCopy(proof,{operationId:String(formData.get('operationId')??''),kind:'PREVIOUS_WEEK',weekStart:String(formData.get('weekStart')??'')});
 revalidatePath('/app/schedule');
 redirect(`/app/schedule/copy-receipt?operation=${receipt.operationId}`);
}

/**
 * Converts a datetime-local value using the workspace timezone before saving.
 * Pass the conversion workspace to the writer so a concurrent timezone change
 * rejects the save instead of silently moving the intended deadline instant.
 * An empty deadline removes the cutoff; return destinations are allowlisted.
 */
async function writeAvailabilityDeadline(formData: FormData, inline: boolean) {
  const session = await requireRoles(MANAGER_ROLES);
  const proof = await requireSessionMutationProof();
  const weekStart = String(formData.get("weekStart") ?? "");
  const returnPath = formData.get("returnTo") === "/app/schedule/settings" ? "/app/schedule/settings" : "/app/schedule";
  const availabilityReturn = formData.get("returnTo") === "/app/availability"
    ? availabilityReturnHref(formData.get("availabilityReturn"), weekStart) : undefined;
  const returnUrl = (suffix: string) => availabilityReturn
    ? `${availabilityReturn}${suffix.includes("&error=") ? "&edit=deadline" : ""}${suffix}`
    : withRosterReturn(`${returnPath}?week=${encodeURIComponent(weekStart)}${suffix}`, rosterReturnHref(formData.get("rosterReturn")));
  const deadlineLocal = String(formData.get("availabilityDeadline") ?? "").trim();
  const t = scheduleWords(formData.get("language") === "es" ? "es" : "en").rules;
  try { await assertOperationalAccess(proof, {kind:'COMPANY'}); }
  catch (error) {
    if (!denied(error)) throw error;
    if (inline) return { error: t.errors.ACCESS_DENIED };
    redirect('/app/schedule?error=ACCESS_DENIED');
  }

  if (!isValidWeekStart(weekStart)) {
    if (inline) return { error: t.errors.INVALID_SHIFT };
    redirect(`${returnPath}?error=INVALID_SHIFT`);
  }

  let deadlineIso: string | undefined;
  const conversionWorkspace = deadlineLocal ? await getWorkspace() : undefined;

  if (deadlineLocal && conversionWorkspace) {
    try { deadlineIso = localDateTimeToInstant(deadlineLocal, conversionWorkspace.timeZone); }
    catch {
      if (inline) return { error: t.errors.INVALID_DEADLINE };
      redirect(returnUrl(`&error=INVALID_DEADLINE&availabilityDeadline=${encodeURIComponent(deadlineLocal)}`));
    }
  }

  try {
    await setAvailabilityDeadline({
      weekStart,
      deadlineIso,
      conversionWorkspace,
      updatedBy: session.id,
      proof,
    });
  } catch (error) {
    if (error instanceof WorkspaceConcurrencyError) {
      if (inline) return { error: t.errors.DEADLINE_WORKSPACE_CHANGED };
      redirect(returnUrl(`&error=DEADLINE_WORKSPACE_CHANGED&availabilityDeadline=${encodeURIComponent(deadlineLocal)}`));
    }
    throw error;
  }

  revalidatePath("/app/schedule");
  revalidatePath("/app/availability");
  revalidatePath("/app/schedule/settings");
  if (inline) return { success: t.deadlineSaved };
  redirect(await rememberScheduleReceipt(proof, returnUrl("&deadlineSaved=1")));
}

export async function setAvailabilityDeadlineAction(formData: FormData) {
  await writeAvailabilityDeadline(formData, false);
}

export async function saveAvailabilityDeadlineInlineAction(formData: FormData) {
  return await writeAvailabilityDeadline(formData, true);
}
