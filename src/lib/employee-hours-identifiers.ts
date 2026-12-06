/** Shared route/read identifiers; this module carries no timecard or mutation code. */
export const hoursRequestId=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
export const hoursRecordId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(v);

export const EMPLOYEE_CORRECTIONS_PAGE_SIZE = 50;
export type CorrectionHistoryFilter = 'waiting' | 'decided';
export type CorrectionHistoryPage = { filter: CorrectionHistoryFilter; page: number };

export function correctionPageNumber(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,2}$/.test(value)) return null;
  const page = Number(value);
  return page <= 10000 / EMPLOYEE_CORRECTIONS_PAGE_SIZE ? page : null;
}

export function parseCorrectionHistory(selection: string): CorrectionHistoryPage | null {
  const match = /^history:(waiting|decided):([0-9]+)$/.exec(selection);
  const page = match && correctionPageNumber(match[2]);
  return match && page ? { filter: match[1] as CorrectionHistoryFilter, page } : null;
}

export function correctionHistoryHref(filter: CorrectionHistoryFilter, page: number, requestId?: string) {
  const params = new URLSearchParams({view: 'corrections'});
  if (requestId) params.set('requestId', requestId);
  if (filter === 'decided') params.set('filter', filter);
  if (page > 1) params.set('page', String(page));
  return '/app/my-time?' + params;
}

export function correctionHistoryLinks(filter: CorrectionHistoryFilter, page: number, total: number) {
  const lastPage = Math.max(1, Math.ceil(total / EMPLOYEE_CORRECTIONS_PAGE_SIZE));
  const newerPage = Math.min(page - 1, lastPage);
  return {
    newer: page > 1 ? correctionHistoryHref(filter, newerPage) : null,
    older: page < lastPage ? correctionHistoryHref(filter, page + 1) : null,
  };
}
