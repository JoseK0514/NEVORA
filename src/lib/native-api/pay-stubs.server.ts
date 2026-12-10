import 'server-only';
import { readFeatureFlags } from '@/lib/feature-flags';
import { issuedCursor, issuedStatementDocument, listIssuedStatements } from '@/lib/payroll/issued-statements';
import type { SessionMutationProof } from '@/lib/shift-changes/types';
import { moduleEnabled } from '@/lib/workspace-presentation/current.server';
import { NATIVE_API_VERSION, nativeJson } from './http.server';
import { payStubCursor, payStubFailure, payStubFilename, payStubId, projectPayStubs } from './pay-stubs';

/**
 * My pay on the Employee's iPhone, on the web's own pay-stub service (src/lib/payroll/issued-statements.ts) and its
 * gates: the payroll flag and the Pay statements module. Both stay as they are; while either is off the phone hears
 * `unsupported` (404) and says pay stubs are turned off. Read only: uploading stays on the web.
 */
async function available(): Promise<boolean> {
  return readFeatureFlags(process.env).payroll && await moduleEnabled('payStatements');
}

const failure = (error: unknown) => { const f = payStubFailure(error); return nativeJson({ apiVersion: NATIVE_API_VERSION, ...f.body }, f.status); };

/** GET /employee/pay/statements and /employee/pay/statements/older/{cursor}: 100 at a time, newest first. */
export async function payStubList(proof: SessionMutationProof, cursorSegment: string | null): Promise<Response> {
  try {
    if (!(await available())) return failure({ code: 'MODULE_OFF' });
    let before = null;
    if (cursorSegment !== null) {
      const cursor = payStubCursor(cursorSegment);
      if (!cursor) return failure({ code: 'INVALID_INPUT' });
      before = issuedCursor(cursor);
    }
    const page = await listIssuedStatements(proof, undefined, false, before);
    return nativeJson({ apiVersion: NATIVE_API_VERSION, state: 'ready', stubs: projectPayStubs(page.statements, proof.employee.id), olderCursor: page.nextCursor });
  } catch (error) {
    return failure(error);
  }
}

/** GET /employee/pay/statements/{id}: the stub's original PDF bytes, only to the person it was issued to. */
export async function payStubDocument(proof: SessionMutationProof, idSegment: string): Promise<Response> {
  try {
    if (!(await available())) return failure({ code: 'MODULE_OFF' });
    const id = payStubId(idSegment);
    if (!id) return failure({ code: 'DOCUMENT_UNAVAILABLE', status: 404 });
    const file = await issuedStatementDocument(proof, id);
    // The service also lets an Owner open any stub; this route is the Employee's own.
    if (file.employeeId !== proof.employee.id) return failure({ code: 'DOCUMENT_UNAVAILABLE', status: 404 });
    return new Response(new Uint8Array(file.bytes), { headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${payStubFilename(file.payday)}"`,
      'content-length': String(file.bytes.length),
      'x-content-sha256': file.sha256,
      'cache-control': 'no-store, private',
      'pragma': 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "sandbox; default-src 'none'; frame-ancestors 'none'",
    } });
  } catch (error) {
    return failure(error);
  }
}
