/* Fade the signed-out copy during an in-place language refresh. Use native opacity animations with the Direction B
 * timings. The refresh starts immediately, and reduced motion skips the fade. */

export const LANG_MOTION = { exit: 0.15, enter: 0.3 } as const;

/** What dips: the words on the page, not the band, the panel colour, the wordmark or the language switch itself (it keeps
 * focus and shows the choice), so the page doesn't flicker. */
export const LANG_FADE_SELECTOR = [
  'main.q-auth .q-auth__brand > :not(.q-auth__brandmark)',
  'main.q-auth .q-auth__col > :not(:has(.q-auth__lang, .ap-lang))',
  'main.q-auth .q-auth__foot',
].join(', ');

const active = new Map<Element, Animation>();

export function prefersReducedMotion() {
  try { return typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; }
}

function targets(): Element[] {
  try { return [...document.querySelectorAll(LANG_FADE_SELECTOR)]; } catch { return []; }
}

function fadeWordsTo(opacity: 0 | 1, duration: number, easing: string): Promise<void> {
  const samples = prefersReducedMotion() ? [] : targets()
    .filter(element => typeof element.animate === 'function')
    .map(element => ({ element, opacity: getComputedStyle(element).opacity }));

  // Read the current opacity before cancelling a fade so a fast refresh can reverse it without a flash.
  for (const animation of active.values()) animation.cancel();
  active.clear();

  const finished = samples.map(({ element, opacity: from }) => {
    const animation = element.animate([{ opacity: from }, { opacity }], {
      duration: duration * 1000,
      easing,
      fill: 'both',
    });
    active.set(element, animation);
    return animation.finished.then(() => {
      // Let the next fade read the held exit opacity. After entry, restore the element's own CSS.
      if (opacity === 1 && active.get(element) === animation) {
        active.delete(element);
        animation.cancel();
      }
    }, () => { /* A new language state interrupted this fade. */ });
  });
  return Promise.all(finished).then(() => undefined);
}

/** The words fade out; resolves when they're out (at once under reduced motion or when there is nothing to fade). */
export function fadeWordsOut(): Promise<void> {
  return fadeWordsTo(0, LANG_MOTION.exit, 'cubic-bezier(0.33, 1, 0.68, 1)');
}

/** Restore natural opacity once the new copy has faded in. */
export function fadeWordsIn() {
  void fadeWordsTo(1, LANG_MOTION.enter, 'cubic-bezier(0.16, 1, 0.3, 1)');
}
