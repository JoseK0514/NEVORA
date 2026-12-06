import {observePendingBrowserReads} from './browser-response-deadline.mjs';

export function observeReportReads(page, origin) {
  return observePendingBrowserReads(page, {origin, pathname: '/api/reports', method: 'POST'});
}
