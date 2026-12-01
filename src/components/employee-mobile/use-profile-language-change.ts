'use client';

import { useRef, useState } from 'react';
import type { PortalLang } from '@/lib/i18n/portal-lang';

const languageUrl = '/api/account/language';
const languageIntent = {'X-Nevora-Language-Preference': '1'};
const requestOptions = () => ({
  cache: 'no-store' as const,
  credentials: 'same-origin' as const,
  redirect: 'error' as const,
  signal: AbortSignal.timeout(4500),
  headers: languageIntent,
});

async function persistLanguage(language: PortalLang) {
  try {
    const response = await fetch(languageUrl, {
      ...requestOptions(),
      method: 'PUT',
      headers: {...languageIntent, 'Content-Type': 'application/json'},
      body: JSON.stringify({ language }),
    });
    if (response.ok) return true;
    if (response.status < 500) return false;
  } catch {
    // A timed-out or dropped response can follow a successful commit.
  }
  try {
    const response = await fetch(languageUrl, requestOptions());
    if (!response.ok) return false;
    const current = await response.json();
    return current?.state === 'ready' && current.savedLanguage === language;
  } catch {
    return false;
  }
}

/** Employee Profile fixes (Dec 1, 2026): the language just chosen, so the reloaded page can focus its button again. */
export const LANGUAGE_FOCUS = 'nv:language-focus';

export function useProfileLanguageChange() {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function pick(language: PortalLang, renderedLanguage?: PortalLang) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setFailed(false);
    const saved = await persistLanguage(language);
    // A different tab can change the saved language while this page still shows the previous choice.
    // Reapply the explicit selection, then reload only when the translated page needs to change.
    if (saved && language !== renderedLanguage) {
      try { sessionStorage.setItem(LANGUAGE_FOCUS, language); } catch { /* Focus starts at the top instead. */ }
      window.location.reload();
      return;
    }
    saving.current = false;
    setBusy(false);
    setFailed(!saved);
  }

  return { pick, busy, failed };
}
