import { Children, createElement, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, rs } from '@rstest/core';
import SchedulePage from './page';
import {rememberScheduleReceipt} from '@/lib/scheduling/route-receipt.server';
import {managementProof} from '@/test/fixtures/management';

const languageFixture = rs.hoisted(() => ({
  failed: false,
  cookies: new Map<string, string>(),
}));
rs.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => ({ value: languageFixture.cookies.get(name) }) }),
  headers: async () => new Headers(),
}));
rs.mock('@/lib/activation/language.server', () => ({
  readPortalLanguage: async () => {
    if (languageFixture.failed) throw new Error('Language lookup unavailable');
    return { state: 'ready', savedLanguage: 'en', language: 'en' };
  },
}));

const receiptCookies = rs.hoisted(() => new Map<string, string>());
rs.mock('@/lib/workspace-routing/cookies.server', () => ({workspaceCookies: async () => ({
  get: (key: string) => ({value: receiptCookies.get(key)}),
  set: (key: string, value: string) => receiptCookies.set(key, value),
})}));
beforeEach(() => {
  receiptCookies.clear();
  languageFixture.failed = false;
  languageFixture.cookies.clear();
});
const f=rs.hoisted(()=>({pending:null as unknown,positions:[] as {id:string,name:string}[], shifts:[] as Record<string,unknown>[], employees:[] as Record<string,unknown>[], history:[] as Record<string,unknown>[], captured:[] as Record<string,unknown>[], managerReads:rs.fn(), dashboard:null as unknown, statuses:[] as {locationId:string,status:string}[], locations:[] as {id:string,shortName:string}[],enabled:true,active:true,role:'EMPLOYEE',reads:rs.fn(),before:[{sourceShiftId:'self-shift',employeeId:'self',locationId:'2',date:'2026-10-05',startTime:'08:00',endTime:'12:00',isDesignatedLead:false,isCalloutApproved:false}],after:[{sourceShiftId:'self-shift',employeeId:'self',locationId:'2',date:'2026-10-05',startTime:'09:00',endTime:'12:00',isDesignatedLead:false,isCalloutApproved:false}]}));
rs.mock('next/navigation',()=>({useRouter:()=>({push:rs.fn()})}));
rs.mock('next/link',()=>({default:({children,...props}:React.ComponentProps<'a'>)=>createElement('a',props,children)}));
rs.mock('@/lib/scheduling/validate-shift',()=>({schedulingIssueMessage:()=>''}));


rs.mock('@/components/status-pill',()=>({StatusPill:()=>null}));
rs.mock('@/components/employee-weekly-confirmation',()=>({EmployeeWeeklyConfirmation:()=>createElement('button',null,'Confirm schedule')}));

rs.mock('@/lib/auth/session',()=>({requireSession:async()=>({id:'self',role:f.role}),requireSessionMutationProof:async()=>({employee:{id:'self',role:f.role},sessionTokenHash:'a'.repeat(64)})}));
rs.mock('@/lib/data/employee-weekly-review.server',()=>({readEmployeeWeeklyReview:async()=>{const {ownPublicationChanges}=await import('../../../lib/notifications/device-state');f.reads('coherent');return {state:f.active?'unpublished':'unavailable',shifts:f.active?f.shifts:[],locations:f.locations,displayedRevisionId:f.active?'latest':null,acknowledgement:{latestRevisionId:'latest',acknowledgedRevisionId:'before',needsAcknowledgement:true,acknowledged:false},intent:{operationId:'operation',authority:'authority'},publicationChanges:f.active?ownPublicationChanges(f.before.filter(s=>s.locationId==='2'),f.after.filter(s=>s.locationId==='2'),'self'):[]};}}));
rs.mock('@/lib/data/employee-schedule',()=>({readEmployeeSchedule:async()=>({state:'unpublished',shifts:f.shifts,locations:f.locations}),emptyScheduleLabel:(state:string)=>state==='published'?'Off — no assignment':state==='unpublished'?'Schedule not published yet':'Schedule unavailable — try again'}));
rs.mock('@/lib/auth/permissions',()=>({isManagerRole:(role:string)=>['MANAGER','OWNER'].includes(role)}));
rs.mock('@/lib/data/employees',()=>({listEmployees:async()=>f.employees,listLocations:async()=>f.locations}));
rs.mock('@/lib/data/schedules',()=>({listWeekShifts:async()=>f.shifts,listScheduleStatuses:async()=>f.statuses}));
const boardFixture=rs.hoisted(()=>({windows:[] as Record<string,unknown>[]}));
beforeEach(()=>{boardFixture.windows=[];});
rs.mock('@/lib/data/schedule-health',()=>({listEmployeeHourTargets:async()=>[],listCoverageWindows:async()=>boardFixture.windows,listLocationStaffingSettings:async()=>[]}));
const coverFixture=rs.hoisted(()=>({rows:[] as Record<string,unknown>[],failed:false}));
beforeEach(()=>{coverFixture.rows=[];coverFixture.failed=false;});
rs.mock('@/lib/data/exchanges',()=>({listManagementCoverage:async()=>{if(coverFixture.failed)throw new Error('Coverage unavailable');return coverFixture.rows;},listOpenCoverage:async()=>[],listEmployeeExchangeActivity:async()=>[]}));

rs.mock('@/app/app/schedule/actions',()=>({copyPreviousWeekAction:rs.fn(),setAvailabilityDeadlineAction:rs.fn(),publishScheduleAction:rs.fn()}));
rs.mock('@/lib/data/schedule-publication-review',()=>({getSchedulePublishReadiness:async()=>({locationName:'West Office',coverageGaps:3,missingLeadBlocks:1,positionNeedsSetup:false,staffingNeedsSetup:false,coverageNeedsSetup:false,underTargetCount:2,overTargetCount:1,unconfiguredTargetCount:1,hasWarnings:true})}));
rs.mock('@/lib/data/week-settings',()=>({getWeekSettings:async()=>null}));
// Clean Manager v3: Schedule shows the week's facts Home used to (availability, open shifts) from the dashboard's read.
rs.mock('@/lib/data/weekly-approved-absences.server',()=>({readWeeklyApprovedAbsences:async()=>({state:'ready',employeeIds:f.employees.map(e=>e.id),rows:[]})}));
rs.mock('@/lib/data/manager-dashboard',()=>({loadScheduleWeekCoverage:async()=>{f.managerReads('coverage');return f.dashboard;}}));
rs.mock('@/lib/data/acknowledgements',()=>({getEmployeeAcknowledgementState:async()=>({latestRevisionId:'latest',acknowledgedRevisionId:'before',needsAcknowledgement:true,acknowledged:false})}));
rs.mock('@/app/app/schedule/acknowledge-actions',()=>({acknowledgeScheduleAction:rs.fn()}));
rs.mock('@/lib/employee-display',()=>({employeeRoleLabel:()=>''}));
rs.mock('@/lib/notifications/config',()=>({readNotificationConfig:()=>({featureEnabled:f.enabled})}));
rs.mock('@/lib/data/publication-revisions',()=>({getLatestPublicationRevision:async()=>({id:'latest'}),listCapturedShiftPositions:async({weekStart,shiftIds}:{weekStart:string;shiftIds:string[]})=>{f.managerReads({weekStart,shiftIds});return f.history.length?f.history:f.captured;},listRevisionShifts:async(id:string)=>{f.reads(id);return f.role==='MANAGER'?f.captured:id==='before'?f.before:f.after;}}));
rs.mock('@/lib/data/notification-state',()=>({sqlNotificationStateRepository:()=>({recipientAccess:async()=>({employeeId:'self',role:f.role,active:f.active,allowedLocationIds:['2']})})}));

beforeEach(()=>{f.dashboard=null;f.statuses=[];f.positions=[];f.shifts=[];f.employees=[];f.captured=[];f.history=[];f.managerReads.mockClear();f.locations=[];f.enabled=true;f.active=true;f.role='EMPLOYEE';f.reads.mockClear();f.after=[{...f.before[0],startTime:'09:00'}];});
async function html(){return renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05'})}));}
it('loads actual history and renders own changes behind authenticated access',async()=>{
 f.after.push({...f.after[0],sourceShiftId:'private',employeeId:'coworker',startTime:'15:00'});
 expect(await html()).toContain('What changed in your schedule');expect(await html()).not.toContain('3:00 PM');expect(f.reads.mock.calls.flat()).toContain('coherent');
});
it('filters revoked location history on both sides and hides unchanged shifts',async()=>{
 // Round 2 (S4): the phone screen's row also holds a short title for narrow phones ("What changed"), drawn only when the disclosure is there, so this names the disclosure itself.
 f.after=[...f.before];expect(await html()).not.toContain('What changed in your schedule');expect(await html()).not.toContain('<details');
 f.after=[{...f.before[0],locationId:'110'}];const result=await html();expect(result).toMatch(/>Removed<\/span>/);/* Review B2 (NV-226): the change is a chip */expect(result).not.toContain('Location 110');
});
it('push feature off retains canonical review while protected access loss discloses no history',async()=>{
 f.enabled=false;expect(await html()).toContain('What changed');
 f.active=false;expect(await html()).not.toContain('What changed');
});

it('a forged success query cannot manufacture a schedule receipt', async () => {
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',acknowledged:'1'})}));
 expect(output).not.toContain('Schedule acknowledged.');
 expect(output).not.toContain('Schedule confirmed.');
});

it('the employee agenda gives overnight assignments an explicit next-day label and a safe location fallback', async () => {
 f.shifts=[{id:'night',employeeId:'self',locationId:'unknown',date:'2026-10-11',startTime:'22:00',endTime:'06:00',scheduleStatus:'PUBLISHED'}];
 const output=await html();
 expect(output).toContain('Ends Mon, Oct 12');
 expect(output).toContain('Location unavailable');
});

it('keeps all seven dates, multiple assignments and directly bound future shift request links',async()=>{
 f.shifts=[{id:'shift a&b',employeeId:'self',locationId:'2',date:'2099-10-06',startTime:'08:00',endTime:'12:00',scheduleStatus:'PUBLISHED'},
 {id:'second',employeeId:'self',locationId:'2',date:'2099-10-06',startTime:'14:00',endTime:'18:00',scheduleStatus:'PUBLISHED'}];
 f.locations=[{id:'2',shortName:'Main Office'}];
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2099-10-05'})}));
 // v5: the week strip keeps all seven dates as real URLs; the shifts open their sheets with the bound request links.
 expect(output.match(/href="\/app\/schedule\?week=2099-10-05&amp;day=2099-10-\d\d"/g)?.length).toBeGreaterThanOrEqual(7);
 expect(output).toContain('/app/exchange/swap?sourceShiftId=shift%20a%26b');
 expect(output).toContain('/app/exchange/callout?shiftId=shift%20a%26b');
 const text=output.replace(/\u00a0/g,' ');expect(text).toContain('8:00 AM'); expect(text).toContain('2:00 PM');
});

rs.mock("@/lib/data/workspaces",()=>({getWorkspace:async()=>({timeZone:"America/Puerto_Rico"})}));



it('keeps the last signed-in Spanish language when the Schedule preference lookup fails', async () => {
  f.role = 'MANAGER';
  f.locations = [{ id: 'main', shortName: 'Main Office' }, { id: 'west', shortName: 'West Office' }];
  languageFixture.failed = true;
  languageFixture.cookies.set('nv-portal-lang', 'es');
  languageFixture.cookies.set('nv-lang', 'en');
  const output = await html();
  expect(output).toContain('lang="es"');
  expect(output).toContain('>Todas las localidades</a>');
});

it('renders every location through the measured selector with a safe expanded fallback', async () => {
  f.role = 'MANAGER';
  const catalogs = [
    ['FUEL - 2', 'FUEL - 110'],
    ['Operations North', 'Operations South', 'Customer Service'],
    ['W'.repeat(16)],
    ['W'.repeat(16), 'W'.repeat(16)],
    Array.from({ length: 3 }, () => 'W'.repeat(16)),
    ['Operations Community Service Center Branch Name'],
    Array.from({ length: 20 }, (_, i) => `Branch ${i}`),
  ];
  for (const names of catalogs) {
    f.locations = names.map((shortName, i) => ({ id: String(i), shortName }));
    // Quiet (v4): the location picker is one menu that lists every location.
    const output = await html();
    expect(output).toContain('>All locations</a>');
    for (const name of names) expect(output).toContain(`>${name}</a>`);
  }
});

rs.mock('@/lib/data/positions',()=>({listPositions:async()=>{f.managerReads('positions');return f.positions;}}));
rs.mock('@/lib/data/schedule-generation-review',()=>({getScheduleGenerationReview:async()=>{f.managerReads('review');return {editable:true,exclusions:[],coverage:null,attempted:0,needsSetup:0};}}));

rs.mock('@/app/app/schedule/generation-actions',()=>({generateWeekAction:rs.fn(),clearGenerationExclusionAction:rs.fn()}));
it('Manager Schedule uses the shared viewport-safe action menu instead of a page-local details dropdown',async()=>{f.role='MANAGER';const output=await html();expect(output).toContain('class="nevora-action-menu"');expect(output).toContain('popover="auto"');expect(output).not.toContain('<details class="schedule-more-menu"');});
it('Manager renders actual assigned positions and captured published names without invented labels',async()=>{f.role='MANAGER';f.positions=[{id:'cashier',name:'Renamed Cashier'}];f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];f.shifts=[{id:'draft',employeeId:'worker',locationId:'north',positionId:'cashier',date:'2026-10-05',startTime:'08:00',endTime:'12:00',scheduleStatus:'DRAFT'},{id:'published',employeeId:'worker',locationId:'north',positionId:'cashier',date:'2026-10-06',startTime:'08:00',endTime:'12:00',scheduleStatus:'PUBLISHED'},{id:'legacy',employeeId:'worker',locationId:'north',date:'2026-10-07',startTime:'08:00',endTime:'12:00',scheduleStatus:'DRAFT'}];f.captured=[{sourceShiftId:'published',positionName:'Captured Cashier'}];const output=await html();expect(output).toContain('Renamed Cashier');expect(output).toContain('Captured Cashier');expect(output.match(/schedule-assigned-position/g)).toHaveLength(2);expect(output).toContain('href="/app/schedule/publish?week=2026-10-05"');expect(renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',plan:'1'})}))).toContain('Build draft');});
it('Employee/Lead do not load Manager review or position catalogs',async()=>{for(const role of ['EMPLOYEE','LEAD']){f.role=role;expect(await html()).not.toContain('Build draft');}expect(f.managerReads).not.toHaveBeenCalled();});
it('protected generated deletion reports scheduling history truthfully',async()=>{f.role='MANAGER';const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',error:'SHIFT_HAS_EXCHANGE_HISTORY'})}));expect(output).toContain('scheduling history');});
it('archived historical assignments retain their captured position identity',async()=>{f.role='MANAGER';f.positions=[{id:'cashier',name:'Renamed Cashier'}];f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];f.shifts=[{id:'archived',employeeId:'worker',locationId:'north',positionId:'cashier',date:'2026-10-05',startTime:'08:00',endTime:'12:00',scheduleStatus:'ARCHIVED'}];f.captured=[{sourceShiftId:'archived',positionName:'Original Cashier'}];const output=await html();expect(output).toContain('Original Cashier');expect(output).not.toContain('Renamed Cashier');});

it('archived row omitted from newer publication resolves its older capture in a single batch',async()=>{f.role='MANAGER';f.positions=[{id:'cashier',name:'Renamed Cashier'}];f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];f.shifts=[{id:'archived',employeeId:'worker',locationId:'north',positionId:'cashier',date:'2026-10-05',startTime:'08:00',endTime:'12:00',scheduleStatus:'ARCHIVED'}];f.captured=[];f.history=[{sourceShiftId:'archived',positionId:'cashier',positionName:'Original Cashier'}];const output=await html();expect(output).toContain('Original Cashier');expect(output).not.toContain('Renamed Cashier');expect(f.managerReads.mock.calls.filter(([arg])=>typeof arg==='object')).toEqual([[{weekStart:'2026-10-05',shiftIds:['archived']}]]);});
it('uncaptured legacy non-Draft assignments keep actual catalog fallback while positionless rows stay unlabeled',async()=>{f.role='MANAGER';f.positions=[{id:'cashier',name:'Actual Cashier'}];f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];f.shifts=[{id:'legacy',employeeId:'worker',locationId:'north',positionId:'cashier',date:'2026-10-05',startTime:'08:00',endTime:'12:00',scheduleStatus:'ARCHIVED'},{id:'positionless',employeeId:'worker',locationId:'north',date:'2026-10-06',startTime:'08:00',endTime:'12:00',scheduleStatus:'ARCHIVED'}];const output=await html();expect(output).toContain('Actual Cashier');expect(output.match(/schedule-assigned-position/g)).toHaveLength(1);});

// Release 1 (board O-BuildPublish): Publish opens Build and publish; the planning panel (?plan=1, from Plan rows) still
// publishes each location.
it.each(['OWNER','MANAGER'])('%s can reach publication for each displayed location',async role=>{
 f.role=role;f.locations=[{id:'loc-1',shortName:'Main Office'},{id:'loc-2',shortName:'West Office'}];
 expect(await html()).toContain('href="/app/schedule/publish?week=2026-10-05"');
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',plan:'1'})}));expect(output).toContain('Publish Main Office');expect(output).toContain('Publish West Office');
});
it('publication review exposes measured warnings before an explicit location-bound confirmation',async()=>{
 f.role='MANAGER';f.locations=[{id:'loc-2',shortName:'West Office'}];
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc-2',publishCheck:'loc-2'})}));
 expect(output).toContain('3 uncovered coverage blocks');expect(output).toContain('1 blocks missing a designated lead');
 expect(output).toContain('2 employees below');expect(output).toContain('1 employees above');expect(output).toContain('1 employees without');
 expect(output).toContain('name="confirmWarnings" value="yes"');expect(output).toContain('Publish West Office anyway');
});
function renderedLinks(output: string, path: string) {
 return [...output.matchAll(/href="([^"]+)"/g)].map(match => new URL(match[1].replaceAll('&amp;', '&'), 'https://nevora.invalid')).filter(url => url.pathname === path);
}
it('Add shift preserves the selected second-location destination',async()=>{
 f.role='MANAGER';f.locations=[{id:'loc-1',shortName:'Main Office'},{id:'loc-2',shortName:'West Office'}];
 // The day card (and its Add shift) needs someone on the team; with nobody, the page offers Go to Team instead.
 f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc-2'})}));
 // Release 1 (board G-O-Schedule): Add shift sits at the foot of the day card and opens on the chosen day.
 const links=renderedLinks(output, '/app/schedule/new');
 expect(links.some(({searchParams:p}) => p.get('week')==='2026-10-05' && p.get('locationId')==='loc-2' && p.get('rosterReturn')==='/app/schedule?week=2026-10-05&location=loc-2')).toBe(true);
 const dayOutput=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc-2',day:'2026-10-07'})}));
 expect(renderedLinks(dayOutput, '/app/schedule/new').some(({searchParams:p}) => p.get('locationId')==='loc-2' && p.get('date')==='2026-10-07' && p.get('rosterReturn')==='/app/schedule?week=2026-10-05&location=loc-2&day=2026-10-07')).toBe(true);
});

it('forged acknowledged query does not manufacture success without canonical receipt',async()=>{const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',acknowledged:'1'})}));expect(output).not.toContain('Schedule confirmed.');});

const operationalPageFixture=rs.hoisted(()=>({denied:false,scoped:false,publish:false,draft:false}));
rs.mock('@/lib/workforce/authority.server',()=>({listWorkforcePermissions:async()=>({access:{},permissions:operationalPageFixture.publish?[{locationId:'main',permission:'PUBLISH_SCHEDULE'}]:[]})}));
rs.mock('@/lib/company-access/operational-scope.server',()=>({isOperationalAuthorizationError:()=>false,readOperationalAuthority:async()=>({state:'ready',authority:'fixture',observedAt:'2026-10-14T12:00:00Z',validForMs:15000,locations:[{id:'main',name:'Managed location',shortName:'Managed'}],scope:{mode:operationalPageFixture.scoped?'LOCATIONS':'COMPANY',locationIds:operationalPageFixture.scoped?['loc']:[]}}),withOperationalCompany:async(_proof:unknown,load:()=>Promise<unknown>)=>operationalPageFixture.denied?{state:'unavailable',reason:'access_denied'}:{state:'ready',data:await load(),authority:'fixture',observedAt:'2026-10-14T12:00:00Z',validForMs:15000}}));
// Composition only; mounted body lifetime is covered by the browser harness.
rs.mock('@/lib/data/coverage-repair.server', () => ({readScopedCoverageGaps: async (_proof: unknown, weekStart: string) => ({
 state:'ready', authority:'fixture',
 data:[{id:'local-gap',title:'Coverage gap at Managed location',detail:'8:00 AM–9:00 AM',href:`/app/schedule/coverage?repair=local&date=${weekStart}&start=08:00&end=09:00&locationId=loc`}],
})}));
rs.mock('@/components/company-access/scoped-read-frame',()=>({ScopedReadFrame:({children,unavailable}:{children?:React.ReactNode;unavailable?:React.ReactNode})=>children??unavailable??null}));
beforeEach(()=>{operationalPageFixture.denied=false;operationalPageFixture.scoped=false;operationalPageFixture.publish=false;operationalPageFixture.draft=false;});

// QA A3-05 (Nov 21, 2026): a location Manager holding Publish schedules had no way to publish from the schedule.
it('a location Manager with Publish schedules gets Publish; one without it gets no publish control (Phase 2, Nov 22, 2026)',async()=>{
 f.role='MANAGER';operationalPageFixture.scoped=true;operationalPageFixture.publish=true;
 // Dec 2, 2026 (Jose): one highlighted action per week state. A week with drafts leads with Publish (white on the band)…
 operationalPageFixture.draft=true;
 const drafted=await html();
 expect(drafted).toMatch(/<a[^>]*href="\/app\/schedule\/publish\?week=[^"]+"[^>]*>Publish<\/a>/);
 expect(drafted).toMatch(/class="b-btn b-btn--white"[^>]*>Publish<\/a>/);
 // …and a published week keeps the publish review one tap away under "…", with nothing highlighted.
 operationalPageFixture.draft=false;
 const granted=await html();
 expect(granted).not.toMatch(/>Publish<\/a>/);
 expect(granted).toMatch(/<a class="nevora-action-menu-item" href="\/app\/schedule\/publish\?week=[^"]+"><strong>Review published schedule<\/strong><\/a>/);
 expect(granted).toContain('<strong>Set shifts needed</strong>');
 expect(granted).not.toContain('Build week');
 expect(granted).toContain('Add shift');
 operationalPageFixture.publish=false;
 const plain=await html();
 expect(plain).not.toMatch(/href="\/app\/schedule\/publish/);
 expect(plain).toContain('Add shift');
});
// Recheck (Nov 23, 2026), the gate's point 4: one location is plain band text, not a button with an aria-label; the phone
// band has no date line and no second Add shift (the day card names the day and ends with Add shift).
it('a one-location Manager sees the place once, as text, and one Add shift per layout',async()=>{
 f.role='MANAGER';operationalPageFixture.scoped=true;
 const output=await html();
 expect(output).toContain('<span class="c-sched-place">');
 expect(output).toContain('<span class="b-date">');
 expect(output).toContain('<span class="sr-only">Location: </span>Managed</span>');
 expect(output).not.toContain('aria-label="Location: Managed"');
 const hero=output.slice(output.indexOf('<header class="b-hero'),output.indexOf('</header>',output.indexOf('<header class="b-hero')));
 expect(hero).not.toContain('Add shift');
 expect(hero).not.toContain('class="b-sub"');
 expect(output).toMatch(/class="b-add"[^>]*>.*?Add shift<\/a>/);
});

it('company denial withholds global schedule rows and all editing controls',async()=>{f.role='MANAGER';operationalPageFixture.denied=true;const output=await html();expect(output).toContain('Company-wide access needed');expect(output).not.toContain('Add shift');expect(output).not.toContain('Publish');expect(f.managerReads).not.toHaveBeenCalled();});
it('an operational company denial does not remove the Employee self schedule',async()=>{operationalPageFixture.denied=true;const output=await html();expect(output).toContain('c-esched');expect(output).toContain('aria-label="Days in this week"');expect(output).not.toContain('Company-wide access needed');expect(f.managerReads).not.toHaveBeenCalled();});

rs.mock('@/lib/company-access/operational-read.server',()=>({readSchedulePendingChanges:async()=>f.pending?{state:'ready',data:f.pending}:{state:'unavailable',reason:'read_failed'},readOperationalSchedule:async(_proof:unknown,query:{weekStart:string;locationId?:string})=>({state:'ready',authority:'fixture',observedAt:'2026-10-14T12:00:00Z',validForMs:15000,coverage:{kind:'LOCATIONS',locationIds:['loc']},data:{weekStart:query.weekStart,selectedLocationId:query.locationId??null,locations:[{id:'loc',name:'Managed location',shortName:'Managed',active:true}],shifts:[{id:'local-shift',scheduleId:'local-week',employeeId:'local',employeeName:'Local Shift',locationId:'loc',date:'2026-10-05',startTime:'08:00',endTime:'12:00',positionName:'Recorded position',isDesignatedLead:false,isCalloutApproved:false,scheduleStatus:operationalPageFixture.draft?'DRAFT':'PUBLISHED'}],roster:[],companyControls:{state:'requires_company'}}})}));
it('uses the actual scoped schedule DTO without loading the canonical full roster',async()=>{f.role='MANAGER';operationalPageFixture.scoped=true;const output=await html();expect(output).toContain('Local Shift');expect(output).toContain('Recorded position');const future=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2030-10-07'})}));expect(future).toContain('/app/schedule/coverage?repair=local&amp;date=2030-10-07');expect(future).toContain('aria-label="Fill the open shift');expect(output).not.toContain('Build and publish');expect(output).not.toContain('Copy previous week');expect(f.managerReads).not.toHaveBeenCalled();});

// G27 (Nov 23, 2026): after a save the scoped Schedule opens on the saved day (`day=` from the actions' redirect), on the
// phone's week strip and as the desktop day view; a day outside the week on screen is ignored.
it('a scoped Schedule opens on the day named by day=',async()=>{
 f.role='MANAGER';operationalPageFixture.scoped=true;
 const pressed=(output:string)=>[...output.matchAll(/<button type="button" class="b-week__d" aria-pressed="true"[^>]*><span>(\w+)<\/span><span class="sr-only"> <\/span><b class="c-num">(\d+)<\/b>/g)].map(m=>`${m[1]} ${m[2]}`);
 const thursday=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc',day:'2026-10-08'})}));
 expect(pressed(thursday)).toEqual(['Thu 8']);
 expect(thursday).toContain('data-days="1"');
 expect(thursday).toContain('Full week');
 const outside=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc',day:'2026-10-15'})}));
 expect(pressed(outside)).toEqual([]);
 expect(outside).toContain('id="schedule-week-agenda"');
 expect(outside).not.toContain('data-days="1"');
});

it.each([
 ['error','INVALID_SHIFT','Couldn’t open that shift. Pick it again from this week.','alert'],
 ['error','SHIFT_HAS_EXCHANGE_HISTORY','This shift has scheduling history and cannot be deleted. Edit it instead.','alert'],
 ['warning','OUTSIDE_AVAILABILITY',"Review this shift: it is outside the employee&#x27;s submitted availability.",'status'],
 ['warning','WEEKLY_HOURS','Review this employee’s scheduled hours; they may exceed 40 hours.','status'],
])('preserves scoped redirect %s=%s and its week/location context',async(field,code,message,role)=>{
 f.role='MANAGER';operationalPageFixture.scoped=true;
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc',[field]:code})}));
 expect(output).toContain(`role="${role}"`);expect(output).toContain(message);
 expect(output).toContain('Local Shift');expect(renderedLinks(output, '/app/schedule/new').some(({searchParams:p})=>p.get('week')==='2026-10-05' && p.get('locationId')==='loc' && p.get('rosterReturn')==='/app/schedule?week=2026-10-05&location=loc')).toBe(true);
 expect(output).toContain('href="/app/schedule?week=2026-09-28&amp;location=loc"');
 expect(output).not.toContain('Shift saved');expect(f.managerReads).not.toHaveBeenCalled();
});
it.each(['updated','deleted'])('a scoped %s route hint prompts inspection without manufacturing a save receipt',async field=>{
 f.role='MANAGER';operationalPageFixture.scoped=true;
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc',[field]:'1'})}));
 expect(output).toContain('Review the current schedule to confirm your change.');expect(output).toContain('role="status"');
 expect(output).not.toContain('Shift saved.');expect(output).not.toContain('Shift deleted.');expect(output).not.toContain('form-success');
});
it('unknown scoped route codes stay generic and cannot manufacture success or echo arbitrary text',async()=>{
 f.role='MANAGER';operationalPageFixture.scoped=true;
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',location:'loc',error:'UNTRUSTED_QUERY_TEXT',warning:'constructor',updated:'untrusted',deleted:'untrusted',published:'loc'})}));
 expect(output).toContain('The schedule could not be updated.');expect(output).toContain('Review the current schedule for any scheduling warnings.');
 expect(output).not.toContain('UNTRUSTED_QUERY_TEXT');expect(output).not.toContain('constructor');expect(output).not.toContain('form-success');
 expect(output).not.toContain('Shift saved');expect(output).not.toContain('Shift saved.');expect(output).not.toContain('Shift deleted.');expect(output).not.toContain('Managed published');
});
it('preserves the Company error and the committed write warning', async () => {
  f.role = 'MANAGER';
  const warning = {week:'2026-10-05', warning:'OUTSIDE_AVAILABILITY'};
  const committedCopy = "Shift saved, but it is outside the employee&#x27;s submitted availability.";
  await rememberScheduleReceipt({...managementProof('self'), sessionTokenHash:'a'.repeat(64)}, '/app/schedule?week=2026-10-05&warning=OUTSIDE_AVAILABILITY');
  const success = await page(warning);
  expect(success).toContain(committedCopy);
  expect(success).toContain('role="status"');
  const error = await page({...warning, error:'INVALID_SHIFT'});
  expect(error).toContain('Couldn’t open that shift. Pick it again from this week.');
  expect(error).toContain('role="alert"');
  expect(error).not.toContain(committedCopy);
});
it('Corporate: the week card names the week and its state, open shifts offer Find cover, and an unplanned location offers Plan',async()=>{
 f.role='MANAGER';f.locations=[{id:'main',shortName:'Main Office'},{id:'west',shortName:'West Office'}];
 f.statuses=[{locationId:'main',status:'PUBLISHED'}];
 f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];
 f.shifts=[{id:'s1',employeeId:'worker',locationId:'main',date:'2026-10-05',startTime:'06:00',endTime:'14:00',scheduleStatus:'PUBLISHED'}];
 const repair='/app/schedule/coverage?week=2026-10-05&date=2026-10-05&locationId=main&start=17%3A00&end=24%3A00&repair=x';
 f.dashboard={availabilitySubmissionSummary:{submittedEmployees:0,eligibleEmployees:8},latestRevision:{affectedLocationId:'main',createdAt:'2026-10-02T15:00:00Z'},
  gaps:[{id:'COVERAGE:a',type:'COVERAGE_GAP',priority:'URGENT',title:'Coverage gap at Main Office',detail:'',href:repair,locationId:'main'},
   {id:'COVERAGE:setup',type:'COVERAGE_GAP',priority:'REVIEW',title:'Staffing setup needed at West Office',detail:'',href:'/app/schedule/settings',locationId:'west'}]};
 // The open shift is still to come (Find cover is offered only before its day is over), so the clock is pinned before it.
 rs.useFakeTimers({toFake:['Date']});rs.setSystemTime(new Date('2026-10-04T12:00:00Z'));
 const output=(await html()).replace(/ /g,' ');
 // Release 1 (board G-O-Schedule): the week card says the week and how much of it the team can see.
 expect(output).toContain('class="c-sched-week__label">Oct 5–11<');
 expect(output).toContain('>1 of 2 published</span>');
 expect(output).toContain('West Office isn’t planned');
 // WCAG 2.5.3: the row is named by what it shows (title and line; the action too on phones), with no aria-label that differs.
 expect(output).not.toContain('aria-label="Plan West Office"');
 const planRows=[...output.matchAll(/<a [^>]*href="\/app\/schedule\?week=2026-10-05&amp;location=west&amp;plan=1#schedule-planning"[^>]*>[\s\S]*?<\/a>/g)].map(match=>match[0]);
 expect(planRows).toHaveLength(2); // the phone row and the desktop row
 for(const row of planRows){
  expect(row).not.toContain('aria-label');
  expect(row.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).toMatch(/^West Office isn’t planned Nothing scheduled this week( Plan)?$/);
 }
 expect(output).toContain('href="/app/schedule?week=2026-10-05&amp;location=west&amp;plan=1#schedule-planning"');
 expect(renderedLinks(output, '/app/schedule/coverage').some(url=>{
  const origin=url.searchParams.get('rosterReturn'); url.searchParams.delete('rosterReturn');
  return url.pathname+url.search===repair && origin==='/app/schedule?week=2026-10-05';
 })).toBe(true);
 // Nov 1 upscale: the open shift's whole row opens Find cover (a chevron, no teal link in the list).
 // Gaps G12 (Nov 23, 2026): the row is named by what it shows ("Open shift"), with no aria-label that says it differently.
 expect(output).toMatch(/<a class="c-row c-sched-row c-sched-row--open" href="[^"]*repair=x&amp;rosterReturn=[^"]+">/);
 expect(output).not.toContain('aria-label="Find cover for the open shift');
 expect(output).not.toContain('>Find cover</a>');
 // The subtitle is the date alone (no "· 2 locations"); the location control and "…" share the title row.
 expect(output).not.toMatch(/· \d+ locations/);
 expect(output).toMatch(/class="c-title__actions"><div class="nevora-action-menu"><button[^>]*class="c-select-btn c-sched-loc"/);
 // Common tasks are direct. Setup and reuse each have a single entry.
 expect(output).toContain('<strong>Schedule settings</strong>');
 expect(output).toContain('<strong>Reuse a week</strong>');
 expect(output).not.toContain('id="schedule-options-settings"');
 expect(output).not.toContain('<strong>Shift times</strong>');
 expect(output).not.toContain('<strong>Build and publish</strong>');
 // Phase 3 (TB-003): the count is its own element beside "Open shifts" (a pill on a narrow grid).
 expect(output).toContain('<b class="c-num">1</b><span> this week</span>');
 // The planning panel (through Build and publish), copy week, templates and add shift stay reachable.
 expect(output).toContain('plan=1#schedule-planning');expect(output).toContain('Reuse a week');
 expect(output).toContain('/app/schedule/templates?week=2026-10-05');expect(output).toMatch(/href="\/app\/schedule\/new\?week=2026-10-05&amp;date=2026-10-\d\d&amp;rosterReturn=[^"]+"/);
 // Once that day is over the phone day says "Not filled" with no action, as the desktop grid does (Owner review, Nov 1).
 rs.setSystemTime(new Date('2026-10-13T12:00:00Z'));
 const past=(await html()).replace(/ /g,' ');
 expect(past).toContain('<span class="c-meta">Not filled</span>');
 expect(past).not.toMatch(/<a class="c-row c-sched-row c-sched-row--open"/);
 // Another week than this one: the week bar offers Today.
 expect(past).toContain('class="c-sched-week__today" href="/app/schedule?week=2026-10-12"');
 rs.useRealTimers();
});
it('v3: a failed dashboard read leaves availability and open shifts out instead of showing zero',async()=>{
 f.role='MANAGER';f.locations=[{id:'main',shortName:'Main Office'}];f.dashboard=null;
 f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];
 f.shifts=[{id:'s1',employeeId:'worker',locationId:'main',date:'2026-10-05',startTime:'06:00',endTime:'14:00',scheduleStatus:'PUBLISHED'}];
 const output=await html();
 expect(output).toContain('Fictional Worker');
 expect(output).not.toContain('availability 0');expect(output).not.toContain('Availability received');expect(output).not.toContain('Open shifts');
});

// Publish changes (Jose, Oct 29): edits to a published week wait; the week card counts them and the edited shift says Changed.
it('Corporate: the week card counts unpublished changes and the edited shift says Changed',async()=>{
 f.role='MANAGER';f.locations=[{id:'main',shortName:'Main Office'}];f.statuses=[{locationId:'main',status:'PUBLISHED'}];
 f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];
 f.shifts=[{id:'s1',employeeId:'worker',locationId:'main',date:'2026-10-05',startTime:'06:00',endTime:'14:00',scheduleStatus:'PUBLISHED'}];
 f.pending={weekStart:'2026-10-05',hasPendingChanges:true,pendingCount:1,neverCaptured:false,latestRevision:null,canPublish:true,truncated:false,
  locations:[{locationId:'main',locationName:'Main Office',pendingCount:1}],
  changes:[{shiftId:'s1',locationId:'main',employeeId:'worker',employeeName:'Fictional Worker',date:'2026-10-05',kind:'CHANGED',fields:['TIME'],before:null,after:null,editCount:1,lastEditedAt:null,lastEditedBy:null}],changedShiftIds:['s1']};
 const output=renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',day:'2026-10-05'})}));
 expect(output).toContain('>Published · </span>1 change</span>');
 f.pending=null;
 expect(renderToStaticMarkup(await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05'})}))).toContain('>Published</span>');
});

// Release 1 fixes (review of Oct 31): distinct change counts, every held shift marked, Send an update only with Updates on,
// and the per-location panel never publishes held changes it hasn't listed.
const presentation=rs.hoisted(()=>({updates:true,payTools:false}));
rs.mock('@/lib/workspace-presentation/current.server',()=>({currentPresentation:async()=>({modules:{timeOff:true,marketplace:true,updates:presentation.updates,payStatements:presentation.payTools,breaks:true}})}));
beforeEach(()=>{presentation.updates=true;presentation.payTools=false;});
const twoPublished=()=>{
 f.role='OWNER';f.locations=[{id:'main',shortName:'Main Office'},{id:'west',shortName:'West Office'}];
 f.statuses=[{locationId:'main',status:'PUBLISHED'},{locationId:'west',status:'PUBLISHED'}];
 f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];
 f.shifts=Array.from({length:60},(_,i)=>({id:`s${i}`,employeeId:'worker',locationId:i%2?'west':'main',date:'2026-10-05',startTime:'06:00',endTime:'07:00',scheduleStatus:'PUBLISHED'}));
};
// One shift moved from Main Office to West Office: one change, counted under both locations.
const moved=(extra:Record<string,unknown>={})=>({weekStart:'2026-10-05',hasPendingChanges:true,pendingCount:1,neverCaptured:false,latestRevision:null,canPublish:true,truncated:false,
 locations:[{locationId:'main',locationName:'Main Office',pendingCount:1},{locationId:'west',locationName:'West Office',pendingCount:1}],
 changes:[{shiftId:'s1',locationId:'west',employeeId:'worker',employeeName:'Fictional Worker',date:'2026-10-05',kind:'CHANGED',fields:['LOCATION'],before:null,after:null,editCount:1,lastEditedAt:null,lastEditedBy:null}],changedShiftIds:['s1'],...extra});
const page=(params:Record<string,string>)=>SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',...params})}).then(renderToStaticMarkup);

it('7a: All locations counts a change once even when it touches two locations; one location counts its own',async()=>{
 twoPublished();f.pending=moved();
 expect(await page({})).toContain('>Published · </span>1 change</span>');
 expect(await page({location:'west'})).toContain('>Published · </span>1 change</span>');
 f.pending=moved({pendingCount:3,locations:[{locationId:'main',locationName:'Main Office',pendingCount:2},{locationId:'west',locationName:'West Office',pendingCount:2}]});
 expect(await page({})).toContain('>Published · </span>3 changes</span>');
 expect(await page({location:'main'})).toContain('>Published · </span>2 changes</span>');
});
it('7b: every held shift says Changed, past the 50-row change list',async()=>{
 twoPublished();
 const ids=f.shifts.map(shift=>shift.id as string);
 // The short list stops at 50 (here s10–s59); the id list has all 60, so s0–s9 are marked too.
 f.pending=moved({pendingCount:60,truncated:true,changes:ids.slice(10).map(shiftId=>({shiftId,locationId:'main',employeeId:'worker',employeeName:'Fictional Worker',date:'2026-10-05',kind:'CHANGED',fields:['TIME'],before:null,after:null,editCount:1,lastEditedAt:null,lastEditedBy:null})),changedShiftIds:ids});
 const output=await page({day:'2026-10-05'});
 // The day card shows the first five rows (s0–s4), none of them in the short list.
 const rows=output.match(/<li><a class="c-row c-sched-row"[\s\S]*?<\/a><\/li>/g)??[];
 expect(rows).toHaveLength(5);
 for(const row of rows)expect(row).toContain('>Changed</span>');
 f.pending=moved({changedShiftIds:['s2']});
 const one=(await page({day:'2026-10-05'})).match(/<li><a class="c-row c-sched-row"[\s\S]*?<\/a><\/li>/g)!;
 expect(one.filter(row=>row.includes('>Changed</span>'))).toHaveLength(1);
});
it('7c: Send an update shows on the published receipt only while Company updates are on',async()=>{
 twoPublished();
 expect(await page({published:'main'})).toContain('href="/app/updates/compose"');
 presentation.updates=false;
 const held=await page({published:'main'});
 expect(held).toContain('Main Office published</');expect(held).not.toContain('/app/updates/compose');expect(held).not.toContain('Send an update');
});
it('Phase 7: the published result is drawn from the read of each location, never from the address alone',async()=>{
 twoPublished();
 const one=await page({published:'main'});
 expect(one).toContain('data-kind="done" data-size="inline"');expect(one).toContain('b-donemark');
 // A location the read does not show as published gets no success, whatever the address says.
 f.statuses=[{locationId:'main',status:'DRAFT'},{locationId:'west',status:'PUBLISHED'}];
 const forged=await page({published:'main'});
 expect(forged).not.toContain('b-donemark');expect(forged).not.toContain('Main Office published');
 // "all" counts what the read holds.
 const some=await page({published:'all'});
 expect(some).toContain('1 of 2 locations published');expect(some).toContain('The rest are not published.');
 f.statuses=[{locationId:'main',status:'PUBLISHED'},{locationId:'west',status:'PUBLISHED'}];
 expect(await page({published:'all'})).toContain('Schedules published');
});
it('7d: with held changes the per-location panel sends the Owner to Build and publish instead of publishing them unseen',async()=>{
 twoPublished();f.statuses=[{locationId:'main',status:'DRAFT'},{locationId:'west',status:'PUBLISHED'}];f.pending=moved();
 const output=await page({plan:'1'});
 expect(output).toContain('1 change not published');expect(output).toContain('href="/app/schedule/publish?week=2026-10-05">Review changes</a>');
 expect(output).not.toContain('Publish Main Office');expect(output).not.toContain('Publish West Office');
 f.pending=null;
 expect(await page({plan:'1'})).toContain('Publish Main Office');
});
// Owner premium (A12): the action is named by the week's state; publication itself is unchanged.
it('names the title action by state: Publish changes while edits wait, nothing once everything is published',async()=>{
 twoPublished();f.pending={...moved(),hasPendingChanges:false,pendingCount:0,locations:[],changes:[],changedShiftIds:[]};
 // A ready read with nothing held: hasPendingChanges false, so no action (Activity has the publication history).
 const quiet=await page({});
 expect(quiet).not.toMatch(/href="\/app\/schedule\/publish\?week=[^"]*" aria-label=/);expect(quiet).not.toContain('>Publish changes<');
 f.pending=moved();
 expect(await page({})).toMatch(/aria-label="Publish changes, [^"]*" class="c-btn c-btn--sm">Publish changes</);
 f.pending=null; // a failed read: unknown, so Publish stays
 expect(await page({})).toMatch(/aria-label="Publish, [^"]*" class="c-btn c-btn--sm">Publish</);
});
// Gaps G33 (Nov 23, 2026): the company phone band does what the location Manager's does. The day card names the day and
// ends with Add shift, so the band has no date line and no second Add shift; Publish stays on the band while edits wait.
it('the company phone band offers Add shift for a populated week and Publish when changes wait',async()=>{
 twoPublished();f.pending={...moved(),hasPendingChanges:false,pendingCount:0,locations:[],changes:[],changedShiftIds:[]};
 const band=(out:string)=>out.slice(out.indexOf('<header class="b-hero'),out.indexOf('</header>',out.indexOf('<header class="b-hero')));
 const quiet=await page({});
 expect(band(quiet)).toContain('Schedule</h1>');
 expect(band(quiet)).not.toContain('class="b-sub"');
 expect(band(quiet)).toContain('aria-label="Add shift, ');
 expect(quiet).toMatch(/class="b-add"[^>]*>.*?Add shift<\/a>/);
 f.pending=moved();
 expect(await page({})).toMatch(/class="c-sched-week-tasks">[\s\S]*?Publish changes</);
});
// Dec 2, 2026 (Jose; findings 11 and 38): one highlighted action per week state, and "Build week" is "Set shifts needed"
// under "…". The phone's row holds the one solid action; the desktop band draws it white and the rest glass.
it('leads each week state with one action: Fill the week, Publish, or nothing once published',async()=>{
 const settled=()=>({...moved(),hasPendingChanges:false,pendingCount:0,locations:[],changes:[],changedShiftIds:[]});
 const tasks=(out:string)=>out.match(/<div class="c-sched-week-tasks">[\s\S]*?<\/div>/)?.[0]??'';
 const desktop=(out:string)=>out.slice(out.indexOf('<span class="c-sched-actions">'),out.indexOf('</header>'));
 const phoneMenu=(out:string)=>out.slice(out.indexOf('id="b-schedule-more-actions"'),out.indexOf('</div></div>',out.indexOf('id="b-schedule-more-actions"')));
 f.role='OWNER';f.locations=[{id:'main',shortName:'Main Office'}];f.employees=[{id:'worker',active:true,firstName:'Fictional',lastName:'Worker',role:'EMPLOYEE'}];
 // Nothing planned: Fill the week is the one solid action, and no "Review schedule" on an empty week.
 f.statuses=[{locationId:'main',status:'NONE'}];f.shifts=[];f.pending=settled();
 const empty=await page({});
 // Web catch-up, gap 3 (Dec 9, 2026): a week with nothing planned is the empty-week moment, its one action Fill the week.
 const moment=empty.match(/<div class="nv-moment c-sched-empty" data-moment="empty-week">[\s\S]*?<\/div><\/div>/)?.[0]??'';
 expect(moment).toContain('<h2 class="nv-moment__t">Nothing planned this week</h2>');
 expect(moment).toContain('class="b-btn b-btn--teal fw-open"');
 expect(moment).not.toMatch(/c-btn/);
 expect(tasks(empty)).toBe('');
 expect(desktop(empty)).toContain('class="b-btn b-btn--white fw-open"');
 expect(empty).not.toContain('Review schedule');
 expect(empty).not.toContain('Review published schedule');
 expect(empty).not.toContain('Build week');
 expect(empty).toContain('<strong>Set shifts needed</strong>');
 expect(empty).not.toMatch(/class="c-sched-week-tasks">[^]*?Set shifts needed/);
 // Drafts: Publish leads; Fill the week stays beside it, quiet.
 f.statuses=[{locationId:'main',status:'DRAFT'}];
 f.shifts=[{id:'d1',employeeId:'worker',locationId:'main',date:'2026-10-05',startTime:'06:00',endTime:'14:00',scheduleStatus:'DRAFT'}];
 const draft=await page({});
 expect(tasks(draft)).toMatch(/^<div class="c-sched-week-tasks"><a [^>]*class="c-btn c-btn--sm">Publish<\/a><button [^>]*class="b-btn b-btn--ghost fw-open"/);
 expect(desktop(draft)).toContain('class="b-btn b-btn--glass fw-open"');
 expect(desktop(draft)).not.toContain('b-btn--white');
 // Published: no highlighted action. The phone has no row; Fill the week is in its "…" menu, and the desktop band keeps
 // it as glass beside a glass Add shift.
 f.statuses=[{locationId:'main',status:'PUBLISHED'}];f.shifts=[{...f.shifts[0],scheduleStatus:'PUBLISHED'}];
 const published=await page({});
 expect(published).not.toContain('class="c-sched-week-tasks"');
 expect(phoneMenu(published)).toMatch(/<button type="button" class="nevora-action-menu-item" aria-haspopup="dialog"><strong>Fill the week<\/strong><\/button>/);
 expect(phoneMenu(published)).toContain('Review published schedule');
 expect(desktop(published)).toContain('class="b-btn b-btn--glass fw-open"');
 expect(desktop(published)).not.toMatch(/b-btn--white|class="c-btn c-btn--sm"/);
 // Spanish names the menu row for what it makes.
 languageFixture.failed=true;languageFixture.cookies.set('nv-portal-lang','es');
 expect(await page({})).toContain('<strong>Definir turnos necesarios</strong>');
});
it('opens settings for the current week and keeps the selected roster available there',async()=>{
 f.role='OWNER';f.locations=[{id:'main',shortName:'Main Office'}];
 const links=renderedLinks(await html(), '/app/schedule/settings');
 expect(links.some(link=>link.searchParams.get('week')==='2026-10-05' && link.searchParams.get('rosterReturn')==='/app/schedule?week=2026-10-05')).toBe(true);
});

it('only mounts the pay estimate when an Owner has enabled pay tools', async () => {
  f.role = 'OWNER';
  f.locations = [{ id: 'main', shortName: 'Main Office' }];
  expect(await html()).not.toContain('id="schedule-labor-cost"');
  expect(await page({ day: '2026-10-07' })).not.toContain('id="schedule-labor-cost"');
  presentation.payTools = true;
  const output = await html();
  expect(output.match(/id="schedule-labor-cost"/g)).toHaveLength(1);
  expect(output).not.toContain('href="#schedule-labor-cost"');
  expect((await page({ day: '2026-10-07' })).match(/id="schedule-labor-cost"/g)).toHaveLength(1);
  f.role = 'MANAGER';
  expect(await html()).not.toContain('id="schedule-labor-cost"');
});

it('reads the generation snapshot only when opening the planning controls', async () => {
  f.role = 'OWNER';
  await html();
  expect(f.managerReads).not.toHaveBeenCalledWith('review');
  const planning = await SchedulePage({ searchParams: Promise.resolve({ week: '2026-10-05', plan: '1' }) });
  expect(renderToStaticMarkup(planning)).toContain('Build draft');
  expect(f.managerReads).toHaveBeenCalledWith('review');
});

it('opens the reuse page and keeps the selected location without executing a company-wide copy', async () => {
  f.role = 'OWNER';
  f.locations = [{id: 'main', shortName: 'Main Office'}, {id: 'west', shortName: 'West Office'}];
  const links=renderedLinks(await page({location:'west'}), '/app/schedule/templates');
  expect(links.some(link=>link.searchParams.get('rosterReturn')==='/app/schedule?week=2026-10-05&location=west')).toBe(true);
});

it.each([
  [{day: '2026-10-07', deleted: '1'}, 'Shift deleted'],
  [{updated: '1'}, 'Shift saved'],
  [{changesPublished: '1'}, 'Changes published'],
  [{deadlineSaved: '1'}, 'Availability deadline updated'],
  [{copied: '98', skipped: '0'}, 'Copied 98'],
  [{warning: 'MULTIPLE_SHIFTS_SAME_DAY'}, 'Changes saved.'],
] as const)('requires evidence of a write before showing an Owner receipt for %j', async (hints, result) => {
  f.role = 'OWNER';
  expect(await page(Object.fromEntries(Object.entries(hints)))).not.toContain(result);
});

it('keeps By person and the selected location when moving to another schedule week',async()=>{
 f.role='OWNER';f.locations=[{id:'west',shortName:'West Office'}];
 const links=renderedLinks(await page({location:'west',by:'person'}),'/app/schedule');
 for(const week of ['2026-09-28','2026-10-12']){
  expect(links.some(link=>link.searchParams.get('week')===week && link.searchParams.get('location')==='west' && link.searchParams.get('by')==='person')).toBe(true);
 }
});

it('keeps the selected roster view when opening an editor or changing location',async()=>{
 f.role='OWNER';f.locations=[{id:'west',shortName:'West Office'},{id:'east',shortName:'East Office'}];
 // A drafted week, so Publish is on the page (Dec 2, 2026: an empty week has no publish or review link).
 f.statuses=[{locationId:'west',status:'DRAFT'}];
 f.shifts=[{id:'d1',employeeId:'worker',locationId:'west',date:'2026-10-05',startTime:'06:00',endTime:'14:00',scheduleStatus:'DRAFT'}];
 const output=await page({by:'person',location:'west'});
 const expected='/app/schedule?week=2026-10-05&location=west&by=person';
 for(const path of ['/app/schedule/new','/app/schedule/templates','/app/schedule/settings','/app/schedule/publish']){
  expect(renderedLinks(output,path).some(link=>link.searchParams.get('rosterReturn')===expected)).toBe(true);
 }
 expect(renderedLinks(output,'/app/availability').some(link=>link.searchParams.get('by')==='person')).toBe(true);
 expect(renderedLinks(output,'/app/schedule').some(link=>link.searchParams.get('location')==='east'&&link.searchParams.get('by')==='person')).toBe(true);
});

it('prints the full selected week and location from a one-day review', async () => {
  twoPublished();
  f.shifts = [
    {...f.shifts[0], date: '2026-10-11', startTime: '21:30', endTime: '06:15', scheduleStatus: 'DRAFT'},
    {...f.shifts[1], date: '2026-10-11'},
  ];

  const output = await page({location: 'main', by: 'person', day: '2026-10-05'});
  const print = output.match(/<section class="schedule-print"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? '';
  expect(print).toContain('Main Office');
  expect(print).not.toContain('West Office');
  expect(print).toContain('Fictional Worker');
  expect(print).toContain('Sun, Oct 11');
  expect(print).toContain('9:30 PM');
  expect(print).toContain('6:15 AM');
  expect(print).toContain('Draft');
  expect(print).not.toContain('<button');
  expect(print).not.toContain('<a ');
});

function releasedCoverage(locationId='west', id='released', requestId='request') {
 rs.useFakeTimers({toFake:['Date']});rs.setSystemTime(new Date('2026-10-04T12:00:00Z'));
 const shift={id,employeeId:'worker',locationId,date:'2026-10-05',startTime:'08:00',endTime:'12:00',scheduleStatus:'PUBLISHED',isCalloutApproved:true};
 f.shifts.push(shift);
 coverFixture.rows.push({id:requestId,kind:'COVERAGE',status:'OPEN',sourceShift:{...shift,locationName:locationId}});
 return shift;
}
function staffingGap(locationId='main', openPlaces=1, start='08:00') {
 return {id:`gap-${locationId}-${start}`,locationId,openPlaces,href:`/app/schedule/coverage?week=2026-10-05&locationId=${locationId}&date=2026-10-05&start=${start}&end=12:00`};
}
beforeEach(()=>{rs.useRealTimers();});
it('released coverage preserves distinct locations and times and the selected location filter',async()=>{
 twoPublished();f.shifts=[];releasedCoverage();
 f.dashboard={gaps:[staffingGap()]};
 const all=await page({by:'person'});
 expect(renderedLinks(all,'/app/exchange').some(link=>link.searchParams.get('requestId')==='request')).toBe(true);
 expect(renderedLinks(all,'/app/schedule/coverage').some(link=>link.searchParams.get('locationId')==='main')).toBe(true);
 expect(renderedLinks(await page({location:'main'}),'/app/exchange')).toHaveLength(0);
 expect(renderedLinks(await page({location:'west'}),'/app/exchange').length).toBeGreaterThan(0);
 f.dashboard={gaps:[staffingGap('west',1,'09:00')]};
 const otherTime=await page({by:'person'});
 expect(renderedLinks(otherTime,'/app/exchange').length).toBeGreaterThan(0);
 expect(renderedLinks(otherTime,'/app/schedule/coverage').length).toBeGreaterThan(0);
});
function rosterOpenPlaces(node: ReactNode): number | undefined {
 for (const child of Children.toArray(node)) {
  if (!isValidElement<{children?:ReactNode;employees?:unknown;openShifts?:{openPlaces?:number}[]}>(child)) continue;
  if (child.props.employees && child.props.openShifts) return child.props.openShifts.reduce((sum,row)=>sum+(row.openPlaces??1),0);
  const found=rosterOpenPlaces(child.props.children);
  if(found!==undefined)return found;
 }
}
it('released coverage replaces only matching staffing places and retains independent releases',async()=>{
 twoPublished();f.shifts=[];releasedCoverage('main','released-a','request-a');releasedCoverage('main','released-b','request-b');
 f.dashboard={gaps:[staffingGap('main',3)]};
 const residualPage=await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',by:'person'})});
 expect(rosterOpenPlaces(residualPage)).toBe(3);
 const residual=renderToStaticMarkup(residualPage);
 expect(renderedLinks(residual,'/app/schedule/coverage').length).toBeGreaterThan(0);
 for(const id of ['request-a','request-b'])expect(renderedLinks(residual,'/app/exchange').some(link=>link.searchParams.get('requestId')===id)).toBe(true);
 f.dashboard={gaps:[staffingGap('main',1)]};
 const replacedPage=await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',by:'person'})});
 expect(rosterOpenPlaces(replacedPage)).toBe(2);
 const replaced=renderToStaticMarkup(replacedPage);
 expect(renderedLinks(replaced,'/app/schedule/coverage')).toHaveLength(0);
 for(const id of ['request-a','request-b'])expect(renderedLinks(replaced,'/app/exchange').some(link=>link.searchParams.get('requestId')===id)).toBe(true);
});
it.each(['assigned','draft','employee','location','time','missing'])('does not infer a vacancy from a %s request',async mismatch=>{
 twoPublished();f.shifts=[];const shift=releasedCoverage();
 if(mismatch==='assigned')shift.isCalloutApproved=false;
 if(mismatch==='draft')shift.scheduleStatus='DRAFT';
 if(mismatch==='employee')shift.employeeId='other';
 if(mismatch==='location')shift.locationId='main';
 if(mismatch==='time')shift.startTime='09:00';
 if(mismatch==='missing')f.shifts=[];
 expect(renderedLinks(await page({by:'person'}),'/app/exchange')).toHaveLength(0);
});
it('coverage read failure retains the roster and reports unavailable in both languages',async()=>{
 twoPublished();coverFixture.failed=true;
 const output=await page({});expect(output).toContain('Fictional Worker');
 const split=output.indexOf('<section class="cm-roster');
 expect(output.slice(0,split)).toContain('Couldn’t check open shifts');
 expect(output.slice(split)).toContain('Couldn’t check open shifts');
 languageFixture.failed=true;languageFixture.cookies.set('nv-portal-lang','es');
 expect(await page({})).toContain('No pudimos verificar los turnos disponibles');
});
it('coverage request links encode identifiers and ignore external staffing links',async()=>{
 twoPublished();f.shifts=[];releasedCoverage('main','released','request & next');
 f.dashboard={gaps:[{...staffingGap(),href:'https://example.invalid/app/schedule/coverage?locationId=main&date=2026-10-05&start=08:00&end=12:00'}]};
 const output=await page({});expect(output).not.toContain('https://example.invalid');
 expect(renderedLinks(output,'/app/exchange').some(link=>link.searchParams.get('requestId')==='request & next'&&link.searchParams.get('tab')==='coverage'&&!link.searchParams.has('next'))).toBe(true);
});

function staffingBoardPlaces(node: ReactNode): number | undefined {
 for (const child of Children.toArray(node)) {
  if (!isValidElement<{children?:ReactNode;employees?:unknown;shiftBoard?:{board:{open:{open:number}[]}}}>(child)) continue;
  if (child.props.employees && child.props.shiftBoard) return child.props.shiftBoard.board.open.reduce((sum,row)=>sum+row.open,0);
  const found=staffingBoardPlaces(child.props.children);
  if(found!==undefined)return found;
 }
}
it.each(['00:00','08:00'])('default shift board exposes released requests with a %s staffing window',async startTime=>{
 twoPublished();f.shifts=[];releasedCoverage('main','released','exact-request');
 boardFixture.windows=[{locationId:'main',dayOfWeek:1,startTime,endTime:startTime==='00:00'?'24:00':'12:00',minimumStaff:1}];
 for(const params of [{},{day:'2026-10-05'}]) {
  const result=await SchedulePage({searchParams:Promise.resolve({week:'2026-10-05',...params})});
  expect(staffingBoardPlaces(result)).toBe(1); // The request never adds another place to the staffing-window count.
  const output=renderToStaticMarkup(result);
  const desktop=output.slice(output.indexOf('<div class="cm-grid-wrap"'));
  expect(desktop).toContain('swb');
  const requests=renderedLinks(desktop,'/app/exchange').filter(link=>link.searchParams.get('requestId')==='exact-request');
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every(link=>link.searchParams.get('rosterReturn')?.includes('week=2026-10-05'))).toBe(true);
  const phone=output.slice(0,output.indexOf('<section class="cm-roster'));
  expect(renderedLinks(phone,'/app/exchange').some(link=>link.searchParams.get('requestId')==='exact-request')).toBe(true);
 }
 expect(renderedLinks(await page({location:'west'}),'/app/exchange')).toHaveLength(0);
});
it('keeps a closed unfilled release visible and opens its exact shift to arrange coverage', async () => {
 twoPublished();
 f.shifts = [];
 releasedCoverage('main', 'closed-release', 'closed-request');
 // The management coverage read only returns active requests.
 coverFixture.rows = [];
 boardFixture.windows = [{locationId:'main', dayOfWeek:1, startTime:'00:00', endTime:'24:00', minimumStaff:1}];
 f.dashboard = {gaps:[staffingGap('main')]};
 const cases: Record<string, string>[] = [{}, {by:'person'}, {day:'2026-10-05'}];
 for (const params of cases) {
  const output = await page(params);
  expect(renderedLinks(output,'/app/schedule/edit').some(link=>link.searchParams.get('shiftId')==='closed-release')).toBe(true);
  expect(renderedLinks(output,'/app/exchange')).toHaveLength(0);
 }
 expect(renderedLinks(await page({location:'west'}),'/app/schedule/edit').some(link=>link.searchParams.get('shiftId')==='closed-release')).toBe(false);
});
it('links a claimed release to management review while the replacement is pending', async () => {
 twoPublished();
 f.shifts = [];
 releasedCoverage('main', 'claimed-release', 'waiting-request');
 coverFixture.rows[0].status = 'MANAGER_PENDING';
 const output = await page({by:'person'});
 expect(renderedLinks(output,'/app/exchange').some(link=>
  link.searchParams.get('tab')==='pending' && link.searchParams.get('requestId')==='waiting-request',
 )).toBe(true);
 expect(renderedLinks(output,'/app/schedule/edit').some(link=>link.searchParams.get('shiftId')==='claimed-release')).toBe(false);
});
