import 'server-only';
import { previewOnboardingRoster, saveOnboardingRoster } from '@/lib/onboarding/roster.server';
import { workspaceMode } from '@/lib/workspace-routing/config.server';
import { currentWorkspaceBinding } from '@/lib/workspace-routing/context.server';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { projectRosterPreview, rosterCommand, rosterPreviewFailure, rosterSaveReply, rosterTable, type RosterPreviewBody, type RosterSaveBody } from './owner-roster';

type Reply = { status: number; body: Record<string, unknown> };

/** The web's roster import runs only where each company has its own workspace (rosterImportAvailable); a single-company
 * deployment refuses it there too, so the app offers Add person instead. */
const notEnabled: Reply = { status: 422, body: { state: 'refused', reason: 'not_enabled' } };

/** POST /owner/roster/preview: the web's preview, which never writes. */
export async function previewOwnerRoster(proof: SessionMutationProof, body: RosterPreviewBody): Promise<Reply> {
  if (workspaceMode() === 'single_company') return notEnabled;
  const result = await previewOnboardingRoster(proof, await currentWorkspaceBinding(), rosterTable(body));
  if ('expectedVersion' in result) return { status: 200, body: { state: 'ready', ...projectRosterPreview(result, body) } };
  return rosterPreviewFailure(result);
}

/** POST /owner/roster: the web's import, all or nothing, checked against the version the preview read. The same
 * operationId on a retry replays the first result. */
export async function saveOwnerRoster(proof: SessionMutationProof, body: RosterSaveBody): Promise<Reply> {
  if (workspaceMode() === 'single_company') return notEnabled;
  return rosterSaveReply(await saveOnboardingRoster(proof, await currentWorkspaceBinding(), rosterCommand(body)));
}
