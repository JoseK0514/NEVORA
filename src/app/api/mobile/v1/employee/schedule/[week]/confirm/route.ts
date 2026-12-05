import { isValidWeekStart } from '@/lib/date-utils';
import { acknowledgeScheduleWeek } from '@/lib/data/acknowledgements';
import { attentionIntent } from '@/lib/data/employee-attention-receipts.server';
import { getWorkspace } from '@/lib/data/workspaces';
import { nativeCommandResult, readCommand } from '@/lib/native-api/commands.server';
import { nativeFailure, withNativeEmployee } from '@/lib/native-api/http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /employee/schedule/{Monday}/confirm { revision, operationId }: confirm the exact published revision the app
 * showed. The web form posts an authority minted from the session at render time; here the bearer is that session, so
 * the server mints the same authority for the presented revision and runs the same CONFIRM_WEEK command. A newer
 * revision answers 409 changed, and the app reloads the week before asking again.
 */
export const POST = (request: Request, context: { params: Promise<{ week: string }> }) => withNativeEmployee(request, true, async proof => {
  const { week } = await context.params;
  const command = await readCommand<{ revision?: unknown }>(request);
  if (!isValidWeekStart(week) || !command || typeof command.revision !== 'string' || !command.revision || command.revision.length > 200) return nativeFailure('invalid', 400);
  const workspace = await getWorkspace();
  const ref = { kind: 'SCHEDULE' as const, id: week, version: command.revision };
  const { authority } = attentionIntent(proof, workspace.id, 'CONFIRM_WEEK', ref, command.operationId);
  return nativeCommandResult(await acknowledgeScheduleWeek({ proof, weekStart: week, expectedRevisionId: command.revision, operationId: command.operationId, authority }));
});
