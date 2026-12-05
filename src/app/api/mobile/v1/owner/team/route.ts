import { suggestNextEmployeeId } from '@/components/company-access/next-employee-id';
import { createEmployeeWithAccess } from '@/lib/company-access/employee-profile.server';
import { readOperationalDirectory } from '@/lib/company-access/operational-read.server';
import { withOperationalCompany } from '@/lib/company-access/operational-scope.server';
import { listPositions } from '@/lib/data/positions';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { parseTeamCreate, projectTeam, teamWriteReply } from '@/lib/native-api/team';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /owner/team: the web Team list's read (readOperationalDirectory), the active positions, and the next Employee ID
 * the web's Add employee form would suggest (none when the IDs aren't all numbers). */
export const GET = (request: Request) => withNativeOwner(request, false, async proof => {
  const directory = await readOperationalDirectory(proof);
  if (directory.state !== 'ready') return nativeFailure(directory.reason === 'access_denied' ? 'denied' : 'unavailable', directory.reason === 'access_denied' ? 403 : 503);
  if (directory.data.mode !== 'COMPANY') return nativeFailure('denied', 403);
  const positions = await withOperationalCompany(proof, () => listPositions()).catch(() => null);
  if (!positions || positions.state !== 'ready') return nativeFailure('unavailable', 503);
  const { employees, locations } = directory.data;
  const suggestedId = suggestNextEmployeeId(employees.filter(e => e.role !== 'OWNER').map(e => e.id)) ?? null;
  return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'ready', ...projectTeam(employees, locations, positions.data, suggestedId) });
});

/** POST /owner/team: add one person with the web's create command. The same operationId on a retry replays the first
 * result, so a lost reply never adds the person twice. */
export const POST = (request: Request) => withNativeOwner(request, true, async proof => {
  const command = parseTeamCreate(await readNativeJson(request, 8192));
  if (!command) return nativeFailure('invalid', 400);
  const { status, body } = teamWriteReply(await createEmployeeWithAccess(proof, command));
  return nativeJson({ apiVersion: NATIVE_API_VERSION, ...body }, status);
});
