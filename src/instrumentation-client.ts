import {routeRefreshFetch} from '@/lib/route-refresh-fetch';
import {routerTransitionStarted} from '@/lib/navigation-coordinator';

/** Next calls this as the router starts a push or replace (including a server redirect's replace). The app's
 * navigation coordinator uses it to know a router navigation is in flight; see createIdentityReload. */
export function onRouterTransitionStart(url:string,navigationType:'push'|'replace'|'traverse'){
 if(navigationType!=='traverse')routerTransitionStarted(url);
}

// Keep current-route Flight renewals from racing a browser document entry.
if(typeof window!=='undefined')window.fetch=routeRefreshFetch(window.fetch.bind(window),()=>window.location.href);
