import { parseCommandId, parsePunchCommand } from './punch-command';
import type { PunchCommand } from './punch-types';

export const OFFLINE_CAPTURE_MS = 12 * 60 * 60 * 1000;
export const OFFLINE_DELIVERY_REVIEW_MS = 4 * 60 * 60 * 1000;
export const OFFLINE_CLOCK_REVIEW_MS = 5 * 60 * 1000;

export type OfflinePunchCommand = Omit<PunchCommand, 'verificationId'> & {
  tabletRecordedAt: string;
  elapsedSinceGrantMs: number | null;
  previousCommandId: string | null;
};

export type OfflineReviewReason = 'clock_disagreement' | 'late_delivery' | 'state_conflict';

type OfflineInput =
  | { operation: 'grant' }
  | { operation: 'sync'; grant: string; command: OfflinePunchCommand };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function parseOfflineInput(value: unknown): OfflineInput | null {
  if (!record(value)) return null;
  if (value.operation === 'grant' && Object.keys(value).length === 1) return { operation: 'grant' };
  if (value.operation !== 'sync' || Object.keys(value).length !== 3 ||
      typeof value.grant !== 'string' || value.grant.length > 3072 || !record(value.command)) return null;
  const { tabletRecordedAt, previousCommandId, elapsedSinceGrantMs, ...payload } = value.command;
  if (Object.hasOwn(payload, 'verificationId') ||
      typeof tabletRecordedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(tabletRecordedAt) ||
      !Number.isFinite(Date.parse(tabletRecordedAt)) || new Date(tabletRecordedAt).toISOString() !== tabletRecordedAt ||
      !(elapsedSinceGrantMs === null || typeof elapsedSinceGrantMs === 'number' &&
        Number.isSafeInteger(elapsedSinceGrantMs) && elapsedSinceGrantMs >= 0 && elapsedSinceGrantMs <= OFFLINE_CAPTURE_MS)) return null;
  try {
    const previous = previousCommandId === null ? null : parseCommandId(previousCommandId);
    const { verificationId: _unused, ...command } = parsePunchCommand({ ...payload, verificationId: '0'.repeat(64) });
    if (previous === command.commandId) return null;
    return { operation: 'sync', grant: value.grant, command: { ...command,
      tabletRecordedAt, elapsedSinceGrantMs, previousCommandId: previous } };
  } catch {
    return null;
  }
}

export function offlineTiming(command: OfflinePunchCommand, issuedAt: number, expiresAt: number, receivedAt: number):
  { state: 'expired' } | { state: 'eligible' } | { state: 'review_required'; reason: OfflineReviewReason } {
  const tabletAt = Date.parse(command.tabletRecordedAt);
  const anchoredAt = command.elapsedSinceGrantMs === null ? null : issuedAt + command.elapsedSinceGrantMs;
  const captureAt = anchoredAt ?? tabletAt;
  if (captureAt < issuedAt || captureAt >= expiresAt) return { state: 'expired' };
  if (anchoredAt === null || Math.abs(tabletAt - anchoredAt) > OFFLINE_CLOCK_REVIEW_MS || tabletAt > receivedAt || tabletAt < issuedAt || tabletAt >= expiresAt) {
    return { state: 'review_required', reason: 'clock_disagreement' };
  }
  if (receivedAt - tabletAt > OFFLINE_DELIVERY_REVIEW_MS) return { state: 'review_required', reason: 'late_delivery' };
  return { state: 'eligible' };
}
