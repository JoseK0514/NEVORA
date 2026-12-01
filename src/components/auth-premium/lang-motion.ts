/* The signed-out pages' language change (Jose, Dec 1, 2026: "make the English / Spanish a smooth switch"). GSAP per the
 * design OS (references/motion-gsap.md): opacity only, the b-tokens durations (exit 0.15s, enter 0.30s), power2.out and
 * expo.out, nothing that moves layout or blocks input. The words dip out, the server renders the page in the new language
 * in place (router.refresh: no reload, so typed fields, scroll and focus stay), and the words come back. The fade and
 * the refresh start together; nothing waits for the motion. Under prefers-reduced-motion nothing animates. */
import gsap from 'gsap';

export const LANG_MOTION = { exit: 0.15, enter: 0.3 } as const;

/** What dips: the words on the page, not the band, the panel colour, the wordmark or the language switch itself (it keeps
 * focus and shows the choice), so the page doesn't flicker. */
export const LANG_FADE_SELECTOR = [
  'main.q-auth .q-auth__brand > :not(.q-auth__brandmark)',
  'main.q-auth .q-auth__col > :not(:has(.q-auth__lang, .ap-lang))',
  'main.q-auth .q-auth__foot',
].join(', ');

export function prefersReducedMotion() {
  try { return typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; }
}

function targets(): Element[] {
  try { return [...document.querySelectorAll(LANG_FADE_SELECTOR)]; } catch { return []; }
}

/** The words fade out; resolves when they're out (at once under reduced motion or when there is nothing to fade). */
export function fadeWordsOut(): Promise<void> {
  const els = targets();
  if (prefersReducedMotion() || !els.length) return Promise.resolve();
  return new Promise(resolve => {
    gsap.to(els, { opacity: 0, duration: LANG_MOTION.exit, ease: 'power2.out', overwrite: 'auto', onComplete: () => resolve(), onInterrupt: () => resolve() });
  });
}

/** The words come back. Always clears the inline opacity at the end, so nothing can stay hidden. */
export function fadeWordsIn() {
  const els = targets();
  if (!els.length) return;
  if (prefersReducedMotion()) { gsap.set(els, { clearProps: 'opacity' }); return; }
  gsap.to(els, { opacity: 1, duration: LANG_MOTION.enter, ease: 'expo.out', overwrite: 'auto', clearProps: 'opacity' });
}
