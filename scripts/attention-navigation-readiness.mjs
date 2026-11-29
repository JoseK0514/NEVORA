import {observePendingBrowserReads} from './browser-response-deadline.mjs';

export function observeAttentionNotificationReads(page, origin) {
  return observePendingBrowserReads(page, {origin, pathname: '/api/notifications', method: 'GET'});
}
