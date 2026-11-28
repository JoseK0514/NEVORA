import {expect, it} from '@rstest/core';
import {createFinderJourney} from './finder-journey';

function history() {
  let state: Record<string, unknown> = {__NA: true, tree: 'retained'};
  return {get state(){return state;}, replaceState(next: Record<string, unknown>){state = next;}};
}
it('restores the exact originating section and private query after Back, without putting the query in browser state', () => {
  const journey = createFinderJourney(), h = history();
  journey.begin('/app?view=attendance&location=one', '/app/employees/ana', 'Ana Rivera', h);
  const origin = h.state;
  expect(JSON.stringify(origin)).not.toContain('Ana');
  h.replaceState({__NA:true});
  journey.commit('/app/employees/ana', h);
  expect(journey.getReturn()?.origin).toBe('/app?view=attendance&location=one');
  expect(journey.canGoBack(h.state)).toBe(true);
  expect(journey.restore('/app?view=attendance&location=one', origin)).toBe('Ana Rivera');
  expect(journey.getReturn()).toBe(null);
  expect(origin.tree).toBe('retained');
});
it('does not reuse a previous visit, another tab entry, or an unrelated route as the origin', () => {
  const journey = createFinderJourney(), h = history();
  journey.begin('/app?view=team', '/app/settings', 'settings', h);
  const origin = h.state;
  h.replaceState({}); journey.commit('/app/settings', h);
  expect(journey.restore('/app?view=attendance', origin)).toBe(null);
  expect(journey.canGoBack({})).toBe(false);
  journey.commit('/app/schedule', h);
  expect(journey.getReturn()).toBe(null);
});
it('same-page results create no return journey; reset removes private query and return state', () => {
  const journey = createFinderJourney(), h = history();
  journey.begin('/app', '/app', 'home', h);
  expect(journey.getReturn()).toBe(null);
  expect(h.state).toEqual({__NA:true,tree:'retained'});
  journey.begin('/app', '/app/settings', 'settings', h);
  const origin = h.state;
  h.replaceState({}); journey.commit('/app/settings', h);
  journey.reset();
  expect(journey.restore('/app', origin)).toBe(null);
  expect(journey.getReturn()).toBe(null);
});
it('forward then back restores the same query without appending history entries', () => {
  const journey = createFinderJourney(), h = history();
  journey.begin('/app?view=team', '/app/settings', 'locations', h);
  const origin = h.state;
  h.replaceState({}); journey.commit('/app/settings', h);
  const destination = h.state;
  expect(journey.restore('/app?view=team', origin)).toBe('locations');
  h.replaceState(origin); journey.commit('/app?view=team', h);
  h.replaceState(destination); journey.commit('/app/settings', h);
  expect(journey.canGoBack(destination)).toBe(true);
  expect(journey.restore('/app?view=team', origin)).toBe('locations');
});
it('keeps the query when the router commits the source synchronously before the popstate callback runs', () => {
  const journey=createFinderJourney(),h=history();
  journey.begin('/app?view=attendance','/app/settings/locations','Locations',h);
  const origin=h.state;
  h.replaceState({});journey.commit('/app/settings/locations',h);
  h.replaceState(origin);journey.commit('/app?view=attendance',h);
  expect(journey.restore('/app?view=attendance',origin)).toBe('Locations');
});
