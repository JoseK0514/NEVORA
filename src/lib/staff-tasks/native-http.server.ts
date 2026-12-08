import 'server-only';

import type { SessionMutationProof } from '../shift-changes/types';
import { nativeFailure } from '../native-api/http.server';
import { staffTaskHttp, type StaffTaskAction } from './http.server';

export async function nativeStaffTask(request: Request, selector: string, id: string | undefined, proof: SessionMutationProof) {
  const post = request.method === 'POST';
  const action: StaffTaskAction | null =
    selector === 'context' && !id ? post ? 'contextPage' : 'context' :
    selector === 'today' && !id && !post ? 'today' :
    selector === 'query' && !id && post ? 'query' :
    selector === 'commands' && !id && post ? 'command' :
    selector === 'history' && !id && post ? 'history' :
    selector === 'detail' && id && !post ? 'read' :
    selector === 'operations' && id && !post ? 'operation' : null;
  return action ? staffTaskHttp(request, action, id, proof) : nativeFailure('not_found', 404);
}
