import type { Period } from '../timecards/project';

export type CorrectionOrigin = 'timecards' | 'paid-time';

export function delegatedCorrectionLinks(employeeId: string, period: Period, origin: CorrectionOrigin) {
  const dates = new URLSearchParams({start: period.startDate, end: period.endDate});
  const person = encodeURIComponent(employeeId);
  const payroll = origin === 'paid-time';
  return {
    form: `/app/timecards/corrections/new/${person}?${dates}${payroll ? '&from=paid-time' : ''}`,
    back: payroll ? `/app/payroll-export/paid-time?${dates}#breaks-${person}` : `/app/timecards?${dates}#timecard-${person}`,
  };
}
