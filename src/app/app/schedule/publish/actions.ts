"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { MANAGER_ROLES, requireRoles } from "@/lib/auth/permissions";
import { isValidWeekStart } from "@/lib/date-utils";
import { getSchedulePublishReadiness } from "@/lib/data/schedule-publication-review";
import { listScheduleStatuses } from "@/lib/data/schedules";
import { publicationStatusHref, rosterReturnHref, withRosterReturn } from "@/lib/scheduling/roster-return";
import { publishScheduleChanges, publishScheduleWithRevision } from "@/lib/data/publication-revisions";
import { assertWorkforcePermission } from "@/lib/workforce/authority.server";
import { isOperationalAuthorizationError } from "@/lib/company-access/operational-scope.server";
import { isManagementAuthorizationError } from "@/lib/data/management-session";

const denied = (error: unknown) => isOperationalAuthorizationError(error) || isManagementAuthorizationError(error);
const back = (weekStart: string, suffix = "") => `/app/schedule/publish?week=${encodeURIComponent(weekStart)}${suffix}`;

/**
 * Build and publish (Release 1, board O-BuildPublish): "Publish N drafts" publishes each chosen draft location of the
 * week through the same revision writer as one location's Publish. Readiness warnings are reviewed first (the page
 * lists them per location; "Publish anyway" confirms). The selected location grants are checked before and re-checked after every
 * write, exactly as publishScheduleAction does; each location commits on its own.
 */
export async function publishDraftsAction(formData: FormData) {
  const session = await requireRoles(MANAGER_ROLES);
  if (session.role !== "OWNER") redirect("/app/schedule?error=ACCESS_DENIED");
  const proof = await requireSessionMutationProof();
  const weekStart = String(formData.get("weekStart") ?? "");
  const locationIds = [...new Set(formData.getAll("locationId").map(String).filter(Boolean))];
  const confirmWarnings = formData.get("confirmWarnings") === "yes";
  const combined = formData.get("includeHeldChanges") === "yes";
  const returnTo = rosterReturnHref(formData.get("rosterReturn"));
  const scope = combined ? null : locationIds.length ? locationIds : null;
  let admission: Awaited<ReturnType<typeof assertWorkforcePermission>>;
  try { admission = await assertWorkforcePermission(proof, "PUBLISH_SCHEDULE", scope); } catch (error) { if (denied(error)) redirect("/app/schedule?error=ACCESS_DENIED"); throw error; }
  const stillAdmitted = async () => { try { await assertWorkforcePermission(proof, "PUBLISH_SCHEDULE", scope, undefined, admission); return true; } catch (error) { if (denied(error)) return false; throw error; } };
  if (!isValidWeekStart(weekStart) || !locationIds.length) redirect("/app/schedule?error=INVALID_PUBLISH");

  if (!confirmWarnings) {
    const affected = new Set(locationIds);
    if (combined) for (const row of await listScheduleStatuses(weekStart)) if (row.status === "PUBLISHED") affected.add(row.locationId);
    const readiness = await Promise.all([...affected].map(locationId => getSchedulePublishReadiness(weekStart, locationId, admission.scope.mode === "LOCATIONS")));
    if (!await stillAdmitted()) redirect("/app/schedule?error=ACCESS_DENIED");
    if (readiness.some(item => item.hasWarnings)) redirect(withRosterReturn(back(weekStart, "&review=1#publish-review"),returnTo));
  }

  let published = 0;
  if (combined) {
    try { if ((await publishScheduleChanges({weekStart, managerId:session.id, proof, draftLocationIds:locationIds})).published) published++; }
    catch (error) { if (denied(error)) redirect("/app/schedule?error=ACCESS_DENIED"); throw error; }
    if (!await stillAdmitted()) redirect("/app/schedule?error=ACCESS_DENIED");
  } else for (const locationId of locationIds) {
    try { if ((await publishScheduleWithRevision({ locationId, weekStart, managerId: session.id, proof, draftOnly: true })).published) published++; }
    catch (error) { if (denied(error)) redirect("/app/schedule?error=ACCESS_DENIED"); throw error; }
    if (!await stillAdmitted()) redirect("/app/schedule?error=ACCESS_DENIED");
  }
  revalidatePath("/app/schedule");
  if (published !== (combined ? 1 : locationIds.length)) redirect(publicationStatusHref(weekStart, returnTo));
  const publishedScope = !combined && locationIds.length === 1 ? encodeURIComponent(locationIds[0]) : "all";
  redirect(`${returnTo ?? `/app/schedule?week=${encodeURIComponent(weekStart)}`}&published=${publishedScope}`);
}
