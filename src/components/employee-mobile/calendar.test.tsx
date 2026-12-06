import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from '@rstest/core';
import type {ReactElement} from 'react';
import {CalendarSubscriptionView} from '../calendar-subscription-panel';
import {onlyB,withoutB} from '../owner-b/test-support';
import {EmployeeCalendarB} from '../employee-b/account-b-client';
// The corporate layout (tablets and desktop) and the phone screen (Direction B): both render, CSS shows one.
const corp=(element:ReactElement)=>withoutB(renderToStaticMarkup(element)),phone=(element:ReactElement)=>onlyB(renderToStaticMarkup(element));
const ready={state:'active' as const,id:'own',generation:'current',issuedAt:'2026-10-27',allowedLocationIds:['loc-1'],authority:'own',observedAt:'2026-10-27',validForMs:45000,canIssue:true};
const base={status:ready,url:null,paused:false,busy:false,notice:'',onCommand:()=>{},onCopy:()=>{},onRetry:()=>{},mobile:true};
// B7 wording (glossary "Calendar feed"): Reset/Revoke link are now "Get a new link" and "Turn off link".
// Inspection Dec 1, 2026: the card is "Your calendar link" (not "Subscription"); only Turn off link is red; neither button
// claims a collapsed state it doesn't have.
it('board E-Calendar: link card with status, setup per calendar app, then Get a new link and Turn off link in red',()=>{
 const html=corp(<CalendarSubscriptionView {...base}/>);
 expect(html).toContain('Your calendar link');expect(html).toContain('>Active<');expect(html).not.toContain('Subscription');expect(html).toContain('Set up your calendar app');
 expect(html).toContain('Apple Calendar');expect(html).toContain('Google Calendar');expect(html).toContain('>Get a new link<');expect(html).toContain('The old link stops working right away.');expect(html).toContain('>Turn off link<');
 expect(html).not.toContain('aria-controls="calendar-link-confirmation"');expect(html).not.toMatch(/<button[^>]*aria-expanded[^>]*>(Get a new link|Turn off link)</);expect(html).toContain('class="em-account-textbtn em-account-textbtn--danger">Turn off link<');expect(html).toContain('class="em-account-textbtn">Get a new link<');
 expect(html).not.toContain('Example week');expect(html).not.toContain('Check NEVORA');
 expect(html.match(/class="c-btn"/g)??[]).toHaveLength(0);
});
it('offers one primary to create a link when there is none',()=>{
 const html=corp(<CalendarSubscriptionView {...base} status={{...ready,state:'none',id:null,generation:null,issuedAt:null,allowedLocationIds:[]}}/>);
 expect(html).toContain('>Off<');expect(html).toContain('>Create calendar link<');expect(html.match(/class="c-btn"/g)).toHaveLength(1);expect(html).not.toContain('>Get a new link<');
});
it('does not offer issuance while current canonical eligibility is absent',()=>{
 const html=corp(<CalendarSubscriptionView {...base} status={{...ready,state:'none',id:null,generation:null,issuedAt:null,allowedLocationIds:[],canIssue:false}}/>);expect(html).toContain('No eligible work location');expect(html).not.toContain('>Create calendar link<');
});
it('keeps the one-time link labelled and selectable, with one primary Copy calendar link',()=>{
 const html=corp(<CalendarSubscriptionView {...base} url="PRIVATE-ONCE"/>);expect(html).toContain('Private link');expect(html).toContain('PRIVATE-ONCE');expect(html).toContain('>Copy calendar link<');expect(html).toContain('Shown once. Copy it now. If you lose it, get a new link.');expect(html).not.toContain('Calendar connected');
 expect(html.match(/class="c-btn"/g)).toHaveLength(1);
});
it('limits an uncertain write to original recovery rather than replacement or revocation',()=>{
 const html=corp(<CalendarSubscriptionView {...base} notice="The result is unknown." pendingKind="ROTATE"/>);expect(html).toContain('Retry original request');expect(html).not.toContain('>Turn off link<');expect(html).not.toContain('>Get a new link<');
});
it('does not render private URL/provider or management actions after pause or denial',()=>{
 expect(renderToStaticMarkup(<CalendarSubscriptionView {...base}/>)).toContain('aria-labelledby="calendar-provider-title"');
 for(const props of [{paused:true},{status:{state:'unauthorized' as const,reason:'access_denied'}}]){
  const html=renderToStaticMarkup(<CalendarSubscriptionView {...base} {...props} url="PRIVATE-ONCE"/>);expect(html).not.toContain('PRIVATE-ONCE');expect(html).not.toContain('aria-labelledby="b-calendar-providers-h"');expect(html).not.toContain('aria-labelledby="calendar-provider-title"');expect(html).not.toContain('>Turn off link<');expect(html).not.toContain('>Get a new link<');
 }
});
it('Direction B phone screen: the link card with its chip, the keep-it-private note and one primary; providers; Reset and Revoke',()=>{
 const none=phone(<CalendarSubscriptionView {...base} status={{...ready,state:'none',id:null,generation:null,issuedAt:null,allowedLocationIds:[]}}/>);
 for(const value of ['Add shifts to your calendar','Keep your shifts in the calendar you already use','Your calendar link','>Off<','Keep the link to yourself','Anyone with it can see your shift times and locations.','>Create calendar link<','Set up your calendar app','Apple Calendar','Google Calendar','Outlook'])expect(none).toContain(value);
 expect(none).toContain('href="/app/more"');expect(none.match(/class="b-btn b-btn--teal b-btn--full b-btn--big"/g)).toHaveLength(1);expect(none).not.toContain('>Get a new link<');
 // Final polish, round 2 (M2): a setting's state in a card header is one chip: grey while off, teal while Active.
 expect(none).toContain('b-chip--grey">Off<');expect(none).not.toContain('class="b-status"');
 const active=phone(<CalendarSubscriptionView {...base}/>);expect(active).toContain('b-chip--teal">Active<');expect(active).toContain('>Get a new link<');expect(active).toContain('>Turn off link<');expect(active).not.toContain('aria-controls="b-calendar-link-confirmation"');
 const once=phone(<CalendarSubscriptionView {...base} url="PRIVATE-ONCE"/>);expect(once).toContain('PRIVATE-ONCE');expect(once).toContain('>Copy calendar link<');expect(once).toContain('id="b-calendar-link"');
 expect(phone(<CalendarSubscriptionView {...base} notice="The result is unknown." pendingKind="ROTATE"/>)).toContain('Retry original request');
 expect(phone(<CalendarSubscriptionView {...base} paused/>)).toContain('Calendar settings paused.');
 const denied=phone(<CalendarSubscriptionView {...base} status={{state:'unauthorized',reason:'access_denied'}}/>);expect(denied).toContain('href="/login"');expect(denied).not.toContain('Set up your calendar app');
 const page=renderToStaticMarkup(<CalendarSubscriptionView {...base} url="PRIVATE-ONCE"/>),ids=[...page.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1]);expect(new Set(ids).size).toBe(ids.length);
});

it('shows where to find current shifts while a subscribed calendar catches up', () => {
 const active = phone(<CalendarSubscriptionView {...base}/>);
 expect(active).toContain('Your calendar app may take time to show changes.');
 expect(active).toMatch(/href="\/app\/schedule"[^>]*>View your current schedule<\/a>/);
 const unauthorized = phone(<CalendarSubscriptionView {...base} status={{state:'unauthorized',reason:'access_denied'}}/>);
 expect(unauthorized).not.toContain('View your current schedule');
});

// Inspection Dec 1, 2026 (build 1320): one name, one message per event inside the card, a permanent status line, and the
// secondary actions in their own Manage link card.
const bProps={...base,confirmation:null,open:null,onOpen:()=>{},onAsk:()=>{},onCancel:()=>{},onConfirm:()=>{}};
const statusLine=(html:string)=>html.match(/<p id="b-calendar-status"[^>]*>([^<]*)<\/p>/);
it('the link card has a status line from the first render, empty while nothing has happened, never inside aria-busy',()=>{
 for(const props of [{status:null},{},{paused:true},{busy:true},{status:{state:'unavailable' as const,reason:'read_failed' as const}}]){
  const html=renderToStaticMarkup(<EmployeeCalendarB {...bProps} {...props}/>);
  expect(statusLine(html)?.[0]).toContain('role="status"');expect(html).not.toContain('aria-busy="true"');
 }
 expect(statusLine(renderToStaticMarkup(<EmployeeCalendarB {...bProps} status={null}/>))?.[1]).toBe('Checking your calendar link…');
 expect(statusLine(renderToStaticMarkup(<EmployeeCalendarB {...bProps} url="PRIVATE-ONCE"/>))?.[1]).toBe('');
 expect(statusLine(renderToStaticMarkup(<EmployeeCalendarB {...bProps} url="PRIVATE-ONCE" notice="Link copied."/>))?.[1]).toBe('Link copied.');
});
it('says each event once, inside the card: the event replaces the standing explanation, and the field has no repeated name',()=>{
 const hidden='For your privacy the link is hidden now. Get a new link if you didn’t copy it.';
 const after=renderToStaticMarkup(<EmployeeCalendarB {...bProps} notice={hidden}/>);
 expect(after.split(hidden)).toHaveLength(2);expect(after).not.toContain('For your privacy the link is shown only once.');expect(after).not.toContain('eb-feedback');
 expect(renderToStaticMarkup(<EmployeeCalendarB {...bProps}/>)).toContain('For your privacy the link is shown only once.');
 const turnedOff='Link turned off. Calendar apps can’t get your shifts through it anymore.';
 const off=renderToStaticMarkup(<EmployeeCalendarB {...bProps} status={{...ready,state:'revoked'}} notice={turnedOff}/>);expect(off).toContain(turnedOff);expect(off).not.toContain('Future access through the previous link has stopped.');
 const once=renderToStaticMarkup(<EmployeeCalendarB {...bProps} url="PRIVATE-ONCE" notice="Link created."/>);
 expect(once).toContain('>Your calendar link<');expect(once).toContain('>Private link<');expect(once).toContain('Shown once. Copy it now. If you lose it, get a new link.');
 expect(once).toContain('class="eb-input eb-input--area eb-cal-link"');expect(once.match(/class="b-btn b-btn--teal b-btn--full b-btn--big"/g)).toHaveLength(1);
 const unknown=renderToStaticMarkup(<EmployeeCalendarB {...bProps} notice="The result is unknown." pendingKind="ROTATE"/>);expect(unknown).not.toContain('Your previous request still needs to be checked');expect(unknown).toMatch(/b-btn--teal[^>]*>.*Retry original request/);
});
it('Manage link: two left-aligned rows, only Turn off is red, the warning lives in the review, no fake collapsed state',()=>{
 const html=renderToStaticMarkup(<EmployeeCalendarB {...bProps}/>);
 expect(html).toContain('id="b-calendar-manage"');expect(html).toContain('>Manage link<');
 expect(html).toContain('aria-labelledby="b-calendar-new-link" aria-describedby="b-calendar-new-link-s"');expect(html).toContain('>If you lost it, shared it or started at another location<');
 expect(html.match(/eb-manage-row--danger/g)).toHaveLength(1);expect(html).not.toContain('eb-textbtn--danger');expect(html).not.toMatch(/<button[^>]*(aria-expanded[^>]*eb-manage-row|eb-manage-row[^>]*aria-expanded)/);
 expect(html).not.toContain('The old link stops working right away.');
 const review=renderToStaticMarkup(<EmployeeCalendarB {...bProps} confirmation={{kind:'ROTATE',generation:'current'}}/>);
 expect(review).toContain('The old link stops working right away.');expect(review).not.toContain('id="b-calendar-manage"');
});
it('while a command runs the card keeps the last status, the setup steps stay, and the rows hold focus without taking presses',()=>{
 const html=renderToStaticMarkup(<EmployeeCalendarB {...bProps} busy pendingKind="ROTATE" open="google"/>);
 expect(statusLine(html)?.[1]).toBe('Saving your calendar request…');expect(html).toContain('b-chip--teal">Active<');
 expect(html).toContain('id="b-calendar-steps-google"');expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);expect(html).not.toContain(' disabled=""');
 expect(html).not.toContain('Retry original request');
});
it('the caret turns without motion when reduced motion is asked for',async()=>{
 const {readFile}=await import('node:fs/promises');
 const css=await readFile(new URL('../employee-b/account.css',import.meta.url),'utf8');
 expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[^@]*\.eb-expand__caret[^}]*transition: none/);
});
