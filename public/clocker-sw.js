/* global self, caches */
const CACHE = 'nevora-clocker-shell-v1';
const SHELL = '/clocker-offline-shell';
const kioskPath = /^\/clocker\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/;
const staticAsset = url => url.origin === self.location.origin && url.pathname.startsWith('/_next/static/') && !url.search;

async function warmShell() {
  const response = await fetch(SHELL, { credentials: 'omit', cache: 'no-store', redirect: 'error' });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) throw Error('Clocker shell unavailable');
  const html = await response.text();
  const assets = new Set();
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1], self.location.origin);
    if (staticAsset(url)) assets.add(url.href);
  }
  if (!assets.size || assets.size > 120 || !html.includes('data-clocker-public-shell')) throw Error('Clocker shell incomplete');
  const cache = await caches.open(CACHE);
  // Publish the shell only once all of its scripts and styles are durable.
  for (const asset of assets) {
    if (await cache.match(asset)) continue;
    const file = await fetch(asset, { credentials: 'omit', redirect: 'error' });
    if (!file.ok) throw Error('Clocker shell asset unavailable');
    await cache.put(asset, file);
  }
  await cache.put(SHELL, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
}

let warming;
function refresh() {
  warming ??= warmShell().finally(() => { warming = undefined; });
  return warming;
}

self.addEventListener('install', event => event.waitUntil(refresh().then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (event.data === 'refresh-clocker-shell' && event.source?.url
    && new URL(event.source.url).origin === self.location.origin && kioskPath.test(new URL(event.source.url).pathname)) {
    event.waitUntil(refresh().catch(() => {}));
  }
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && kioskPath.test(url.pathname) && !url.search) {
    event.respondWith((async () => {
      try {
        const online = await fetch(request);
        if (![502, 503, 504].includes(online.status)) return online;
        return await (await caches.open(CACHE)).match(SHELL) ?? online;
      } catch {
        return await (await caches.open(CACHE)).match(SHELL) ?? Response.error();
      }
    })());
  } else if (staticAsset(url) && ['script','style','font'].includes(request.destination)) {
    event.respondWith((async () => await (await caches.open(CACHE)).match(request) ?? fetch(request))());
  }
});
