import {afterEach, expect, it, rs} from '@rstest/core';
import type {MouseEvent} from 'react';
const guard=rs.hoisted(()=>({accept:true}));
rs.mock('./kit/use-discard-guard',()=>({leaveWithDiscardGuard:(leave:()=>void)=>{if(guard.accept)leave();}}));
import {finderJourney} from '@/lib/finder-journey';
import {returnToFinder} from './finder-back-link';
function setup() {
  let state:unknown={};
  const history={get state(){return state;},replaceState(next:unknown){state=next;},back:rs.fn()};
  finderJourney.begin('/app/schedule?week=one','/app/timecards','Timecards',history);
  history.replaceState({});finderJourney.commit('/app/timecards',history);
  rs.stubGlobal('window',{history,location:{pathname:'/app/timecards',search:'',hash:''}});
  const event={button:0,preventDefault:rs.fn()} as unknown as MouseEvent<HTMLAnchorElement>;
  return {history,event,replace:rs.fn()};
}
afterEach(()=>{finderJourney.reset();guard.accept=true;rs.unstubAllGlobals();});
it('uses native Back for the proven destination entry',()=>{
  const {history,event,replace}=setup();
  returnToFinder(event,replace);
  expect(history.back).toHaveBeenCalledOnce();expect(replace).not.toHaveBeenCalled();
});
it('replaces the recorded origin after refresh without blindly traversing history',()=>{
  const {history,event,replace}=setup();history.replaceState({});
  returnToFinder(event,replace);
  expect(history.back).not.toHaveBeenCalled();
  expect(replace).toHaveBeenCalledWith('/app/schedule?week=one');
  expect(finderJourney.commit('/app/schedule?week=one',history)).toBe('Timecards');
});
it('discard cancellation never arms or navigates an explicit query return',()=>{
  const {history,event,replace}=setup();history.replaceState({});guard.accept=false;
  returnToFinder(event,replace);
  expect(history.back).not.toHaveBeenCalled();expect(replace).not.toHaveBeenCalled();
  expect(finderJourney.commit('/app/schedule?week=one',history)).toBe(null);
});
it('leaves modified clicks and out-of-router links to the browser',()=>{
  const {history,event,replace}=setup();history.replaceState({});
  returnToFinder({...event,ctrlKey:true},replace);returnToFinder(event);
  expect(event.preventDefault).not.toHaveBeenCalled();expect(replace).not.toHaveBeenCalled();
  expect(finderJourney.commit('/app/schedule?week=one',history)).toBe(null);
});
