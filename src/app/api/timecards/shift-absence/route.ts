import {getSession, requireSessionMutationProof} from '@/lib/auth/session';
import {correctionJson} from '@/lib/time-corrections/http.server';
import {parseAbsenceSelection} from '@/lib/timecards/absence-check';
import {parseShiftAbsenceCommand} from '@/lib/timecards/shift-absence';
import {readShiftAbsence, recordShiftAbsence} from '@/lib/timecards/shift-absence.server';
import {reportHandledServerError, withServerErrorDiagnostics} from '@/lib/server-error';
import {isOperationalAuthorizationError} from '@/lib/company-access/operational-scope.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function withOwner(request: Request, run: (proof: Awaited<ReturnType<typeof requireSessionMutationProof>>) => Promise<Response>) {
  return withServerErrorDiagnostics('/api/timecards/shift-absence', async () => {
    if (request.headers.get('x-nevora-timecards') !== '1' ||
      (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin')) {
      return correctionJson({status:'unavailable'},403);
    }
    try {
      const session = await getSession();
      if (!session) return correctionJson({status:'unavailable'},401);
      if (session.role !== 'OWNER' || request.headers.get('x-nevora-actor') !== session.id) return correctionJson({status:'unavailable'},403);
      return await run(await requireSessionMutationProof());
    } catch (error) {
      if (isOperationalAuthorizationError(error)) return correctionJson({status:'unavailable'},403);
      reportHandledServerError(error, '/api/timecards/shift-absence');
      return correctionJson({status:'unavailable'},503);
    }
  });
}

export async function GET(request: Request) {
  return withOwner(request, async proof => {
    let selection;
    try {
      const params = new URL(request.url).searchParams;
      if ([...params.keys()].length !== 5) throw Error('Invalid selection');
      selection = parseAbsenceSelection(Object.fromEntries(params));
    } catch {
      return correctionJson({status:'invalid'},400);
    }
    const detail = await readShiftAbsence(proof, selection);
    return detail ? correctionJson(detail,200) : correctionJson({status:'conflict'},409);
  });
}

export async function POST(request: Request) {
  return withOwner(request, async proof => {
    let command;
    try {
      command = parseShiftAbsenceCommand(await request.json());
    } catch {
      return correctionJson({status:'invalid'},400);
    }
    const result = await recordShiftAbsence(proof, command);
    return correctionJson(result, result.status === 'saved' ? 200 : result.status === 'unavailable' ? 503 : 409);
  });
}
