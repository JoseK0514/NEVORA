// Dec 2 decisions (Jose): before there is a team, open shifts aren't counted. Things to do agrees with Home and the badge:
// today's open shifts sit under Older items (listed, not counted) for an Owner with nobody else, and nowhere else changes.
import {createElement,type ComponentProps} from 'react';
import {expect,it,rs} from '@rstest/core';
import type {ActionCenter,ActionItem} from '@/lib/action-center/project';
import type {Today} from '@/lib/today/project';

rs.mock('next/link',()=>({default:({children,prefetch:_prefetch,...props}:ComponentProps<'a'>&{prefetch?:boolean})=>createElement('a',props,children)}));
rs.mock('next/navigation',()=>({useRouter:()=>({refresh(){}})}));
const {groupThingsToDo}=await import('./manager-inbox-corp');

const gap={id:'COVERAGE_GAP:loc-1:2026-10-16',type:'COVERAGE_GAP',category:'scheduling',priority:'URGENT',title:'Open all day',detail:'Today · Main Office · Needs 1 person',
 href:'/app/schedule',dateTime:'2026-10-16T00:00',endDateTime:'2026-10-16T23:59',locationId:'loc-1'} as ActionItem;
const snapshot:Extract<ActionCenter,{state:'ready'}>={state:'ready',observedAt:'2026-10-16T14:30:00Z',validForMs:30000,weekStart:'2026-10-12',items:[gap],limitedAttendance:false,
 counts:{total:1,scheduling:1,requests:0,timekeeping:0}};
const today=(teamSize:number):Today=>({state:'ready',observedAt:'2026-10-16T14:30:00Z',validForMs:60000,timeZone:'America/Puerto_Rico',today:'2026-10-16',
 counts:{scheduled:0,clockedIn:0,late:0,notClockedIn:0},shifts:[],missed:[],setupProgress:{teamSize,publishedSchedule:false,registeredClocks:0,peopleWithPins:0,paySchedule:false}});

it('keeps an Owner\'s open shifts out of the count until someone else is on the team',()=>{
 const alone=groupThingsToDo(snapshot,today(1),'America/Puerto_Rico',true,false,'en','OWNER');
 expect(alone.value.count).toBe(0);
 expect(alone.families.flatMap(f=>f.groups).some(g=>g.id==='open')).toBe(false);
 expect(alone.more.find(g=>g.id==='plan')?.count).toBe(1);
 // Today's open shift waits with the later ones, so the row isn't called "later this week".
 expect(alone.more.find(g=>g.id==='plan')?.rows[0].title).toBe('Open shifts this week');
 expect(groupThingsToDo(snapshot,today(1),'America/Puerto_Rico',true,false,'es','OWNER').more.find(g=>g.id==='plan')?.rows[0].title).toBe('Turnos disponibles esta semana');
 expect(groupThingsToDo(snapshot,today(2),'America/Puerto_Rico',true,false,'en','OWNER').value.count).toBe(1);
 // A Manager is always part of a team; a scoped read with only them in it still counts.
 expect(groupThingsToDo(snapshot,today(1),'America/Puerto_Rico',true,true,'en','MANAGER').value.count).toBe(1);
});
