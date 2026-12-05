import { businessDate } from '@/lib/business-time';
import { isValidWeekStart, weekStartFor } from '@/lib/date-utils';
import { readEmployeeWeeklyReview } from '@/lib/data/employee-weekly-review.server';
import { getWorkspace } from '@/lib/data/workspaces';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { projectSchedule } from '@/lib/native-api/projections';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /employee/schedule/current or /employee/schedule/YYYY-MM-DD (a Monday): the person's published week.
 * Only published shifts are returned; drafts never reach the app. */
export const GET = (request: Request, context: { params: Promise<{ week: string }> }) => withNativeEmployee(request, false, async proof => {
  const { week } = await context.params;
  const workspace = await getWorkspace();
  const currentWeekStart = weekStartFor(businessDate(new Date(), workspace.timeZone));
  const weekStart = week === 'current' ? currentWeekStart : week;
  if (!isValidWeekStart(weekStart)) return nativeFailure('invalid', 400);
  const review = await readEmployeeWeeklyReview(proof, weekStart);
  if (review.state === 'unavailable') return nativeFailure('unavailable', 503);
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...projectSchedule(review, weekStart, currentWeekStart, workspace.timeZone) });
});
