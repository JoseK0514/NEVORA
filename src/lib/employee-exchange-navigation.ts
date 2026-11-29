/** Only the personal archive opened from Requests belongs to that section. */
export function isTrackedShiftHistory(tab: unknown, from: unknown) {
  const single = (value: unknown) => Array.isArray(value) && value.length === 1 ? value[0] : value;
  return single(tab) === 'requests' && single(from) === 'requests';
}

export function shiftHistoryHref(fromRequests = false, month: string | null = null) {
  const query = new URLSearchParams({tab: 'requests'});
  if (fromRequests) query.set('from', 'requests');
  if (month) query.set('month', month);
  return '/app/exchange?' + query.toString();
}
