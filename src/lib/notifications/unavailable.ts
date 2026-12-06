import { preferredAuthLang } from '../auth-copy';
import { PORTAL_LANG_COOKIE, signedInDocumentLang } from '../i18n/portal-lang-cookie';

const copy = {
  en: { title: 'This notification is unavailable', action: 'Back to notifications' },
  es: { title: 'Esta notificación no está disponible', action: 'Volver a notificaciones' },
};

/** Every unavailable source has the same status and content, including deleted and expired notices. */
export function unavailableNotification(request: Request) {
  const headers = new Headers({ 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer' });
  if (!request.headers.get('accept')?.includes('text/html')) {
    headers.set('Content-Type', 'text/plain; charset=utf-8');
    return new Response('This notification is unavailable.', { status: 404, headers });
  }
  const hint = request.headers.get('cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith(PORTAL_LANG_COOKIE + '='))?.slice(PORTAL_LANG_COOKIE.length + 1);
  const lang = signedInDocumentLang(hint, preferredAuthLang(request.headers.get('accept-language')));
  const { title, action } = copy[lang];
  headers.set('Content-Type', 'text/html; charset=utf-8');
  const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · NEVORA</title><link rel="stylesheet" href="/notification-unavailable.css"><main><h1>${title}</h1><a href="/app/notifications">${action}</a></main></html>`;
  return new Response(html, { status: 404, headers });
}
