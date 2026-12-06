import 'server-only';
import {createHash, createHmac, timingSafeEqual} from 'node:crypto';
import type {SessionMutationProof} from '@/lib/shift-changes/types';
import {workspaceCookies} from '@/lib/workspace-routing/cookies.server';

const lifetimeSeconds = 90;
const fields = ['week', 'location', 'day', 'updated', 'deleted', 'changesPublished', 'deadlineSaved', 'warning'] as const;
type Hints = Partial<Record<typeof fields[number], string>>;
/** Pages a schedule command returns to. Availability is where the deadline editor sends the Owner back after a save. */
const receiptPaths = ['/app/schedule', '/app/availability'] as const;
type ReceiptPath = typeof receiptPaths[number];
function receiptContext(hints: Hints, path: ReceiptPath = '/app/schedule') {
  if (!hints.updated && !hints.deleted && !hints.changesPublished && !hints.deadlineSaved && !hints.warning) return null;
  const values = fields.map(field => hints[field] ?? '');
  // Schedule keeps its original context, so receipts issued before this change still verify.
  return JSON.stringify(path === '/app/schedule' ? values : [path, ...values]);
}
function cookieName(context: string) {
  return 'nv-schedule-result-' + createHash('sha256').update(context).digest('hex').slice(0, 24);
}
function signature(proof: SessionMutationProof, context: string, expires: number) {
  return createHmac('sha256', proof.sessionTokenHash).update(JSON.stringify(['schedule-result-v1', proof.employee.id, context, expires])).digest();
}

/** The write already committed. A missing browser receipt must never cause a retry of that write. */
export async function rememberScheduleReceipt(proof: SessionMutationProof, destination: string) {
  const url = new URL(destination, 'https://nevora.invalid');
  const path = receiptPaths.find(candidate => candidate === url.pathname);
  if (!path) return destination;
  const context = receiptContext(Object.fromEntries(url.searchParams), path);
  if (!context) return destination;
  const expires = Date.now() + lifetimeSeconds * 1000;
  try {
    (await workspaceCookies()).set(cookieName(context), expires + '.' + signature(proof, context, expires).toString('hex'), {
      path, httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: lifetimeSeconds,
    });
  } catch { /* The destination still shows the current roster. */ }
  return destination;
}

/** A bookmark or a different session cannot establish completion of a schedule command. */
export async function hasScheduleReceipt(proof: SessionMutationProof, hints: Hints, path: ReceiptPath = '/app/schedule') {
  const context = receiptContext(hints, path);
  if (!context) return false;
  try {
    const value = (await workspaceCookies()).get(cookieName(context))?.value ?? '';
    const match = /^(\d{13})\.([0-9a-f]{64})$/.exec(value);
    if (!match) return false;
    const expires = Number(match[1]), now = Date.now();
    return expires > now && expires <= now + lifetimeSeconds * 1000 &&
      timingSafeEqual(Buffer.from(match[2], 'hex'), signature(proof, context, expires));
  } catch { return false; }
}
