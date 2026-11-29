export type OutcomeKind = 'TIME_OFF' | 'TIME_CORRECTION';
export type OutcomeReadReceipt =
  | {state: 'read' | 'unavailable'}
  | {state: 'unread'; version: string; operationId: string; authority: string};

export function validOutcomeReceipt(value: unknown, kind: OutcomeKind): value is OutcomeReadReceipt {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  if (row.state === 'read' || row.state === 'unavailable') return Object.keys(row).length === 1;
  return row.state === 'unread' && Object.keys(row).length === 4
    && typeof row.operationId === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(row.operationId)
    && typeof row.authority === 'string' && /^[a-f0-9]{64}$/.test(row.authority)
    && typeof row.version === 'string' && (kind === 'TIME_OFF' ? /^[a-f0-9]{64}$/ : /^r:[1-9]\d*$/).test(row.version);
}
