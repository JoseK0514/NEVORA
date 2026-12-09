'use server';

import {readSessionMutationProof} from '@/lib/auth/session';
import {readShiftCoworkers, type ShiftCoworkersRead} from '@/lib/data/employee-shift-coworkers.server';

/** Web catch-up, gap 1 (Dec 9, 2026): Employee Home's "Working with you", from the read the iPhone's coworkers endpoint
 * uses (readShiftCoworkers: the person's own published shift only, names in the short form, no IDs or contact details).
 * The session comes from the HttpOnly cookie here, never from the page; with no session the card says it didn't load. */
export async function loadShiftCoworkers(shiftId: string): Promise<ShiftCoworkersRead> {
  if (typeof shiftId !== 'string' || !shiftId || shiftId.length > 200) return {state: 'not_found'};
  const proof = await readSessionMutationProof();
  if (!proof) return {state: 'unavailable'};
  try { return await readShiftCoworkers(proof, shiftId); } catch { return {state: 'unavailable'}; }
}
