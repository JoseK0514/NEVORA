import 'server-only';

import { nativeFailure } from '../native-api/http.server';
import type { SessionMutationProof } from '../shift-changes/types';
import { communicationHttp, type CommunicationAction } from './http.server';

export async function nativeTeamUpdates(request: Request, selector: string, id: string | undefined, proof: SessionMutationProof) {
  const post = request.method === 'POST';
  const action: CommunicationAction | null =
    !id && post && (selector === 'command' || selector === 'preview') ? selector :
    !id && !post && (selector === 'context' || selector === 'list') ? selector :
    id && !post && (selector === 'operation' || selector === 'read') ? selector : null;
  if (!action) return nativeFailure('not_found', 404);
  return communicationHttp(request, proof.employee.role === 'OWNER' ? 'MANAGER' : 'EMPLOYEE', action, id, proof);
}
