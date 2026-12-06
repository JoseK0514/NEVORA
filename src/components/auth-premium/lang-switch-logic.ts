import type { AuthLang } from "@/lib/auth-copy";

/* The smooth language switch's rules, kept free of React and the DOM so they are tested directly (lang-switch.test.tsx).
 * A press stores the choice, starts the words' fade-out and the in-place refresh together (the refresh never waits for the
 * motion), and remembers the language it left. The words come back, and the switch takes presses again, on whichever
 * comes first: the page arriving in the new language, the refresh ending without it, or a safety timeout. Offline it
 * does nothing, because Next turns a failed refresh into a full navigation to the browser's offline page. */

export const LANG_SWITCH_TIMEOUT_MS = 8000;

export type LangSwitchDeps = {
  store(next: AuthLang): void;
  fadeOut(): void;
  fadeIn(): void;
  /** The in-place refresh, or null outside the app router (then `reload` is used). */
  refresh: (() => void) | null;
  reload(next: AuthLang): void;
  online(): boolean;
  setTimer(run: () => void, ms: number): () => void;
};

export function createLangSwitch(deps: LangSwitchDeps) {
  let from: AuthLang | null = null, cancelTimer: (() => void) | null = null;
  const settle = () => { from = null; cancelTimer?.(); cancelTimer = null; deps.fadeIn(); };
  return {
    /** A press of the language switch while the page shows `current`. Returns what happened, for tests. */
    press(next: AuthLang, current: AuthLang): "ignored" | "offline" | "reload" | "switching" {
      if (from !== null || next === current) return "ignored";
      if (!deps.online()) return "offline";
      if (!deps.refresh) { deps.reload(next); return "reload"; }
      from = current;
      deps.store(next);
      deps.fadeOut();
      deps.refresh();
      cancelTimer = deps.setTimer(() => { if (from !== null) settle(); }, LANG_SWITCH_TIMEOUT_MS);
      return "switching";
    },
    /** The page now shows `lang`; true when that finished a switch (the words come back and it can be announced). */
    shown(lang: AuthLang): boolean {
      if (from === null || from === lang) return false;
      settle();
      return true;
    },
    /** The refresh ended; if the page still shows the old language, bring the words back anyway. */
    refreshEnded(lang: AuthLang) { if (from !== null && from === lang) settle(); },
    /** The switch is leaving the page: stop the timer, leave no hidden words. */
    dispose() { if (from !== null) settle(); },
    get busy() { return from !== null; },
  };
}
