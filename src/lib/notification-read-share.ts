import type {PrivatePanelState} from './private-snapshot-client';
import type {EmployeeViewSnapshot} from './employee-view';

/**
 * One notifications read for the page and the bell (review Dec 2, 2026, finding 21).
 *
 * The Notifications page owns the /api/notifications read while it is open (its own lifetime, early renewal, offline
 * hold and refresh after Mark read). It shares each state it publishes here, and the header bell and the More count
 * follow it instead of polling the same list on their own. When the page closes, they go back to their own read.
 * Nothing here is stored beyond memory, and nothing outlives the page's controller: the page's pause, expiry and
 * sign-out clear what followers see in the same publication.
 */
export type SharedNotificationRead = {
 state: PrivatePanelState<EmployeeViewSnapshot>;
 /** The page has a result or a definite state (not its first check). */
 settled: boolean;
 /** The last refusal was a signed-out 401, not a 403. */
 ended: boolean;
 refresh: () => void;
};

const sources = new Map<string, {owner: object; read: SharedNotificationRead}>();
const listeners = new Set<() => void>();
const notify = () => {for (const listener of [...listeners]) listener();};

/** The page's newest state for this authority (the bell's and the page's authority are the same string). */
export function sharedNotificationRead(authority: string): SharedNotificationRead | undefined {
 return sources.get(authority)?.read;
}

/** Follow the page's reads; returns the unsubscribe. */
export function subscribeNotificationReads(listener: () => void): () => void {
 listeners.add(listener);
 return () => {listeners.delete(listener);};
}

/** The page's side: share each state it publishes, then withdraw when it stops. */
export function shareNotificationRead(authority: string, refresh: () => void) {
 const owner = {};
 let ended = false, settled = false;
 return {
  denied(signedOut: boolean) {ended = signedOut;},
  publish(state: PrivatePanelState<EmployeeViewSnapshot>) {
   const current = sources.get(authority);
   if (current && current.owner !== owner) return;
   if (state.snapshot?.state === 'ready') ended = false;
   settled ||= state.snapshot !== null || state.paused || !state.refreshing;
   sources.set(authority, {owner, read: {state, settled, ended, refresh}});
   notify();
  },
  withdraw() {
   if (sources.get(authority)?.owner !== owner) return;
   sources.delete(authority);
   notify();
  },
 };
}
