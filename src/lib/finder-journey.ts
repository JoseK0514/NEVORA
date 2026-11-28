/** Query text stays in memory for this shell only. Browser history contains opaque entry tokens, never names/queries. */
type EntryHistory = {state: unknown; replaceState(data: unknown, unused: string): void};
type Journey = {origin: string; destination: string; query: string; token: string};
const SOURCE = 'nevoraFinderSource', TARGET = 'nevoraFinderTarget';
const entry = (state: unknown): Record<string, unknown> => state && typeof state === 'object' ? state as Record<string, unknown> : {};
const address = (href: string) => {
  const url = new URL(href, 'https://nevora.invalid');
  return url.pathname + (url.search ? '?' + url.searchParams.toString() : '') + url.hash;
};
export function createFinderJourney() {
  let journey: Journey | null = null, active: Journey | null = null, pending = false, sequence = 0;
  const listeners = new Set<() => void>();
  const publish = (next: Journey | null) => {if (next === active) return; active = next; for (const listener of listeners) listener();};
  return {
    subscribe(listener: () => void) {listeners.add(listener); return () => {listeners.delete(listener);};},
    getReturn: () => active,
    begin(origin: string, destination: string, query: string, history: EntryHistory) {
      journey = null; pending = false; publish(null);
      if (address(origin) === address(destination)) return;
      journey = {origin, destination, query, token: `${Date.now()}-${++sequence}`};
      pending = true;
      history.replaceState({...entry(history.state), [SOURCE]: journey.token, [TARGET]: undefined}, '');
    },
    commit(location: string, history: EntryHistory) {
      if (!journey) return;
      if (address(location) === address(journey.destination) && (pending || entry(history.state)[TARGET] === journey.token)) {
        pending = false;
        history.replaceState({...entry(history.state), [TARGET]: journey.token, [SOURCE]: undefined}, '');
        publish(journey);
      } else if (address(location) !== address(journey.origin)) {
        journey = null; pending = false; publish(null);
      } else publish(null);
    },
    restore(location: string, state: unknown) {
      if (!journey || entry(state)[SOURCE] !== journey.token || address(location) !== address(journey.origin)) return null;
      pending = false; publish(null);
      return journey.query;
    },
    canGoBack: (state: unknown) => !!active && entry(state)[TARGET] === active.token,
    reset() {journey = null; pending = false; publish(null);},
  };
}
export const finderJourney = createFinderJourney();
