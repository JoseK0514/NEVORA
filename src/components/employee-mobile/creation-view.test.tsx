
import {expect,it,rs} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
rs.mock('@/app/app/exchange/actions',()=>({shiftChangeAction:rs.fn(),reconcileShiftChangeAction:rs.fn()}));
import {CreationView} from './creation-view';
import {EmployeeCreationOperation} from './creation-operation';
import {creationKey,type EmployeeCreationSnapshot,type CreationDraft} from '@/lib/employee-creation';
import {onlyB} from '../owner-b/test-support';
const fields={sourceShiftId:'own',sourceEpisodeId:'11111111-1111-4111-8111-111111111111',sourceTermsFingerprint:'v1:'+'a'.repeat(64)};
const read:Extract<EmployeeCreationSnapshot,{state:'ready'}>={state:'ready',kind:'creation',authority:'a'.repeat(64),observedAt:'2026-10-27T12:00:00Z',validForMs:45000,timeZone:'America/Puerto_Rico',enabled:true,mode:'callout',selection:'own',source:{id:'own',date:'2026-11-03',weekStart:'2026-11-02',startTime:'22:00',endTime:'06:00',location:'Main',position:'Support',lead:false,fields},targets:[],partial:false,check:{allowed:true,notice:null},coverage:{allowed:false,notice:null}};
const draft:CreationDraft={sourceKey:creationKey(fields),targetKey:null,reason:'OTHER',note:'Unsaved private note'};
const render=(snapshot:EmployeeCreationSnapshot|null=read,paused=false,d=draft)=>renderToStaticMarkup(<CreationView state={{snapshot,paused,refreshing:false}} authority={read.authority} mode="callout" sourceId="own" draft={d} operation={new EmployeeCreationOperation()} onDraft={()=>{}} onReview={()=>{}} onRefresh={()=>{}} onSubmit={()=>{}} onRetry={()=>{}}/>);
it('renders native own-report choices, required Other details and original overnight shift without management actions',()=>{
 const html=render();expect(html).toContain('Ends Wed, Nov 4');expect(html).toContain('type="radio"');expect(html).toContain('needed for Other');expect(html).toContain('Send to manager');expect(html).not.toContain('Approve');
 // Direction B (phones): Cancel and the title on the hero; the one form stays in the page as the screen's card.
 const b=onlyB(html);expect(b).toContain('>Can’t work this shift</h1>');expect(b).toContain('>Cancel</a>');expect(b).not.toContain('<form');
 expect(html.match(/<form/g)).toHaveLength(1);expect(html).toContain('class="c-sheet-body b-keep"');
});
it('releases private draft and shift UI on pause, denial, changed binding or module-off',()=>{
 for(const [snapshot,paused]of [[read,true],[{state:'unavailable',reason:'access_denied'},false],[{...read,authority:'b'.repeat(64)},false],[{...read,enabled:false,source:null},false]] as const){const html=render(snapshot as EmployeeCreationSnapshot,paused);expect(html).not.toContain('Unsaved private note');expect(html).not.toContain('Main');expect(html).not.toContain('Send to manager');}
});
it('requires a deliberate source review after new terms without discarding the unsent note',()=>{
 const html=render(read,false,{...draft,sourceKey:'old-reviewed-terms'});expect(html).toContain('Review updated shift');expect(html).toContain('Unsaved private note');expect(html).toMatch(/disabled[^>]*>Send to manager/);
});
it('keeps failed swap discovery distinct from empty and preserves the separately checked cover destination',()=>{
 const snapshot={...read,mode:'swap' as const,targets:null,partial:true,check:{allowed:false,notice:'Some checks unavailable'},coverage:{allowed:true,notice:null}};
 const html=renderToStaticMarkup(<CreationView state={{snapshot,paused:false,refreshing:false}} authority={read.authority} mode="swap" sourceId="own" draft={draft} operation={new EmployeeCreationOperation()} onDraft={()=>{}} onReview={()=>{}} onRefresh={()=>{}} onSubmit={()=>{}} onRetry={()=>{}}/>);
 expect(html).toContain('Shift options couldn’t be checked');expect(html).not.toContain('No eligible shifts');expect(html).toContain('Offer this shift for cover instead');
});
it('shows one explanation for verified-empty swap choices',()=>{
 const snapshot={...read,mode:'swap' as const,targets:[],check:{allowed:false,notice:'No eligible shifts to swap with right now.'}};
 const html=renderToStaticMarkup(<CreationView state={{snapshot,paused:false,refreshing:false}} authority={read.authority} mode="swap" sourceId="own" draft={draft} operation={new EmployeeCreationOperation()} onDraft={()=>{}} onReview={()=>{}} onRefresh={()=>{}} onSubmit={()=>{}} onRetry={()=>{}}/>);
 // Nov 21, 2026: the empty answer stands where the list would be, once, with no dead Send button.
 expect(html.match(/No one to swap with right now/g)).toHaveLength(1);expect(html).not.toContain('No eligible shifts');
 expect(html).not.toContain('Choose a teammate to swap with');expect(html).not.toContain('Send swap request');
});
it('says what still works when a swap has no one to choose (Nov 21, 2026)',()=>{
 const swap=(snapshot:unknown)=>renderToStaticMarkup(<CreationView state={{snapshot:snapshot as EmployeeCreationSnapshot,paused:false,refreshing:false}} authority={read.authority} mode="swap" sourceId="own" draft={draft} operation={new EmployeeCreationOperation()} onDraft={()=>{}} onReview={()=>{}} onRefresh={()=>{}} onSubmit={()=>{}} onRetry={()=>{}}/>);
 const empty={...read,mode:'swap' as const,targets:[],partial:false,check:{allowed:false,notice:'No eligible shifts to swap with right now.'}};
 const offer=swap({...empty,coverage:{allowed:true,notice:null}});
 expect(offer.match(/Offer this shift for cover instead/g)).toHaveLength(1);expect(offer).toContain('You can offer yours to your team.');
 const none=swap({...empty,coverage:{allowed:false,notice:null}});
 expect(none).not.toContain('Offer this shift');expect(none).toContain('Your shift is still yours.');
 // Teammates exist but none could be checked: a different answer, with the way to try again.
 const unchecked=swap({...empty,partial:true,check:{allowed:false,notice:'Some shift options couldn’t be checked. Refresh to try again.'},coverage:{allowed:false,notice:null}});
 expect(unchecked).toContain('Teammates’ shifts couldn’t be checked');expect(unchecked).toContain('>Check again</button>');
 expect(unchecked).not.toContain('Send swap request');expect(unchecked).not.toContain('No one to swap with');expect(unchecked).not.toContain('Some shift options');
});
it('names no one it cannot name: the can’t-work and cover rows are text only, with no icon tile (upscale S10)',()=>{
 const callout=render();expect(callout).toContain('Your manager reviews this report');expect(callout).toContain('You keep the shift unless your manager approves');expect(callout).not.toMatch(/class="c-av/);
 const snapshot={...read,mode:'cover' as const,check:{allowed:true,notice:null}};
 const cover=renderToStaticMarkup(<CreationView state={{snapshot,paused:false,refreshing:false}} authority={read.authority} mode="cover" sourceId="own" draft={draft} operation={new EmployeeCreationOperation()} onDraft={()=>{}} onReview={()=>{}} onRefresh={()=>{}} onSubmit={()=>{}} onRetry={()=>{}}/>);
 expect(cover).toContain('Your team at Main');expect(cover).not.toMatch(/class="c-av/);
});

it('links an existing absence to its own record and removes the duplicate report form',()=>{
 const html=render({...read,check:{allowed:false,notice:null,reportId:'own-report'}});
 expect(html).toContain('You already reported this shift');
 expect(html).toContain('href="/app/exchange?tab=requests&amp;requestId=own-report"');
 expect(html).not.toContain('Send to manager');expect(html).not.toContain('Unsaved private note');
});
