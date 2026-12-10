import { isOperationalAuthorizationError } from '@/lib/company-access/operational-scope.server';
import { GenerationConflictError, GenerationPermissionError, GenerationScopeError, GenerationTargetNotDraftError } from '@/lib/data/generation-guards';
import { generateWeekDraft } from '@/lib/data/schedule-generation';
import { getWorkspace } from '@/lib/data/workspaces';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { isWeekStart } from '@/lib/native-api/owner-schedule';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ weekStart: string }> };
const respond = (body: object, status = 200) => nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);

export const POST = (request: Request, { params }: Context) => withNativeOwner(request, true, async proof => {
  const { weekStart } = await params;
  const raw = await readNativeJson(request, 2048);
  if (!isWeekStart(weekStart) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return nativeFailure('invalid', 400);
  const { mode, scope, locationId, ...extra } = raw as Record<string, unknown>;
  if ((mode !== 'BUILD_WEEK' && mode !== 'FILL_GAPS_ONLY') || Object.keys(extra).length) return nativeFailure('invalid', 400);
  const locationScope = scope === 'ALL' && locationId === undefined ? {kind:'ALL' as const} :
    scope === 'SELECTED' && typeof locationId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(locationId)
      ? {kind:'SELECTED' as const,locationIds:[locationId]} : null;
  if (!locationScope) return nativeFailure('invalid', 400);
  try {
    const workspace = await getWorkspace();
    const result = await generateWeekDraft({ proof, workspaceId:workspace.id, actorEmployeeId:proof.employee.id, weekStart, mode, locationScope });
    return respond({ state:'done', result: {
      status:result.status, changed:result.changed, undoToken:result.undoToken, weekStart, mode, locationIds:result.locationIds,
      summary:result.summary, gaps:result.gaps, warnings:result.warnings, setupExceptions:result.excludedLocations,
    } });
  } catch (error) {
    if (error instanceof GenerationPermissionError || isOperationalAuthorizationError(error)) return nativeFailure('denied', 403);
    if (error instanceof GenerationTargetNotDraftError) {
      return respond({ state:'refused', reason:'TARGET_NOT_DRAFT', locations:error.locationNames }, 422);
    }
    if (error instanceof GenerationScopeError) return nativeFailure('invalid', 400);
    if (error instanceof GenerationConflictError) return respond({ state:'changed', reason:'conflict' }, 409);
    if (error && typeof error === 'object' && 'code' in error && /^(ECONN|ETIMEDOUT|UND_ERR|FETCH|57014)/.test(String(error.code))) {
      return respond({ state:'unknown' }, 202);
    }
    throw error;
  }
});
