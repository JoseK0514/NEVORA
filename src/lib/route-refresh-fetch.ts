/** A current-route-tree RSC refresh must not cancel a document navigation in WebKit.
 * Next turns a failed Flight read into a hard navigation to its source URL. The
 * browser can reject that read before pagehide when another document is loading.
 * A refresh may also read an ancestor layout route. Keep only these read-only requests alive through unload; the old document can
 * then leave without its rejection starting a competing navigation. Explicit
 * abort signals, credentials, responses and errors are passed through unchanged.
 */
const installed = Symbol.for('nevora.current-route-fetch');
export function routeRefreshFetch(request: typeof fetch, currentHref: () => string): typeof fetch {
  if ((request as typeof fetch & { [installed]?: boolean })[installed]) return request;
  const wrapped: typeof fetch = (input, init) => {
    let keepalive = false;
    try {
      const supplied = input instanceof Request ? input : null;
      const current = new URL(currentHref());
      const url = new URL(supplied ? supplied.url : String(input), current);
      const headers = new Headers(init?.headers ?? supplied?.headers);
      keepalive = init?.keepalive === undefined && supplied?.keepalive !== true
        && (init?.method ?? supplied?.method ?? 'GET').toUpperCase() === 'GET'
        && url.origin === current.origin
        && (url.pathname === current.pathname || current.pathname.startsWith(url.pathname + '/'))
        && (url.pathname === '/app' || url.pathname.startsWith('/app/'))
        && headers.get('rsc') === '1'
        && !headers.has('next-router-prefetch') && !headers.has('next-router-segment-prefetch');
    } catch { /* Invalid inputs still go to native fetch and retain its failure. */ }
    return request(input, keepalive ? { ...init, keepalive: true } : init);
  };
  Object.defineProperty(wrapped, installed, { value: true });
  return wrapped;
}
