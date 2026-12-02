/* The signed-out pages' language change (Jose, Dec 1, 2026: "make the English / Spanish a smooth switch"). GSAP per the
 * signed-out design: opacity only, with a 0.15s exit and 0.30s enter. The browser animations do not move layout or
 * block input. The words dip out, the server renders the page in the new language
 * in place (router.refresh: no reload, so typed fields, scroll and focus stay), and the words come back. The fade and
 * the refresh start together; nothing waits for the motion. Under prefers-reduced-motion nothing animates. */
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

const activeFades = new Map<Element, Animation>();

function cancelFade(element: Element, animation: Animation) {
  if (activeFades.get(element) !== animation) return;
  activeFades.delete(element);
  animation.cancel();
}

function fade(element: Element, opacity: number, seconds: number, easing: string) {
  const currentOpacity = getComputedStyle(element).opacity;
  activeFades.get(element)?.cancel();
  const animation = element.animate([{opacity: currentOpacity}, {opacity}], {
    duration: seconds * 1000, easing, fill: 'forwards',
  });
  activeFades.set(element, animation);
  return animation;
}

/** Fade the old words if the browser supports motion. The language refresh starts independently. */
export async function fadeWordsOut(): Promise<void> {
  if (prefersReducedMotion() || typeof Element.prototype.animate !== 'function') return;
  await Promise.all(targets().map(element =>
    fade(element, 0, LANG_MOTION.exit, 'cubic-bezier(.215,.61,.355,1)').finished.catch(() => undefined)));
}

/** Restore the new words, including interrupted switches, and release every retained opacity effect. */
export function fadeWordsIn() {
  const elements = new Set(targets());
  const skipMotion = prefersReducedMotion() || typeof Element.prototype.animate !== 'function';
  for (const [element, animation] of activeFades) {
    if (skipMotion || !elements.has(element)) cancelFade(element, animation);
  }
  if (skipMotion) return;
  for (const element of elements) {
    const animation = fade(element, 1, LANG_MOTION.enter, 'cubic-bezier(.19,1,.22,1)');
    const release = () => cancelFade(element, animation);
    void animation.finished.then(release, release);
  }
}
