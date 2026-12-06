/** Management notices share one same-origin, session-bound read command.
 * Navigation remains independent; only a confirmed write refreshes the badge. */
export async function markNotificationRead(authority: string, notificationId: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher('/api/notifications/read', {method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000), keepalive: true,
    headers: {'Content-Type': 'application/json', 'X-Nevora-Notification-Read': '1', 'X-Nevora-Employee-View': authority}, body: JSON.stringify({notificationId})});
  if (!response.ok) throw Error('Read not confirmed');
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('nevora:notifications-changed'));
}
