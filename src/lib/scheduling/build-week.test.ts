import {describe, expect, it} from '@rstest/core';
import {expandWeekPattern, parseBuildWeekRows, privateDraftPatterns, reviewBuildWeek, reviewPrivateDraft} from './build-week';

const row = {locationId: 'main', date: '2026-12-01', startTime: '08:00', endTime: '16:00', positionId: 'barista', people: 2};
const existing = {...row, id: '1', state: 'assigned' as const, count: 1};

describe('Build week', () => {
  it('treats midnight to midnight as the whole selected day', () => {
    const week = '2026-11-30';
    const rows = expandWeekPattern(week, 'main', [
      {days:[5],startTime:'00:00',endTime:'00:00',positionId:'barista',people:2},
    ]);
    expect(parseBuildWeekRows(week,rows)).toEqual([
      {locationId:'main',date:'2026-12-05',startTime:'00:00',endTime:'24:00',positionId:'barista',people:2},
    ]);
  });

  it('counts a private draft and a request opening without calling them assigned', () => {
    const inputs = [
      {...existing, id: 'private', state: 'private' as const},
      {...existing, id: 'requests', state: 'requests' as const},
    ];
    expect(reviewBuildWeek([row], inputs).rows[0]).toMatchObject({assigned: 0, private: 1, requests: 1, add: 0});
    expect(reviewBuildWeek([row], [existing, inputs[1]]).rows[0]).toMatchObject({assigned: 1, requests: 1, add: 0});
  });

  it('matches the position first and uses a given assignment only once', () => {
    const rows = [{...row, positionId: null, people: 1}, {...row, people: 1}];
    const result = reviewBuildWeek(rows, [existing, {...existing, id: '2', positionId: 'cook'}]);
    expect(result.rows.map(item => [item.assigned, item.add])).toEqual([[1, 0], [1, 0]]);
    expect(reviewBuildWeek([row], [{...existing, positionId: 'cook'}]).rows[0].add).toBe(2);
  });

  it('credits a shift ending at midnight regardless of its equivalent stored time', () => {
    const midnight = {...row,startTime:'18:00',endTime:'00:00',people:1};
    const stored = {...existing,startTime:'18:00',endTime:'24:00'};
    expect(reviewBuildWeek([midnight],[stored]).rows[0]).toMatchObject({assigned:1,add:0});
    expect(()=>parseBuildWeekRows('2026-11-30',[midnight,{...midnight,endTime:'24:00'}])).toThrow('DUPLICATE_WEEK_ROW');
  });

  it('flags a reduction without dropping existing assignments, drafts or request openings', () => {
    const result = reviewBuildWeek([{...row, people: 1}], [
      {...existing, count: 2},
      {...existing, id: 'extra', state: 'private', count: 1},
      {...existing, id: 'offer', state: 'requests', count: 1},
    ]);
    expect(result.rows[0]).toMatchObject({assigned: 2, private: 1, requests: 1, add: 0, excess: 3});
  });

  it('does not count dead assignees as coverage and leaves their rows visible for review', () => {
    const result = reviewBuildWeek([row], [{...existing, state: 'inactive'}]);
    expect(result.rows[0]).toMatchObject({assigned: 0, add: 2, inactive: 1});
  });

  it('expands fourteen intervals per location while keeping each location independent', () => {
    const opening = {startTime:'08:00', endTime:'14:00', positionId:null, people:1};
    const closing = {...opening, startTime:'14:00', endTime:'20:00'};
    const weekdays = [0,1,2,3,4], weekend = [5,6];
    const main = expandWeekPattern('2026-11-30', 'main', [
      {...opening, days:weekdays}, {...closing, days:weekdays},
      {...opening, startTime:'09:00', endTime:'14:00', days:weekend}, {...closing, days:weekend},
    ]);
    const west = main.map(shift => ({...shift, locationId:'west', endTime:shift.date === '2026-12-05' && shift.startTime === '14:00' ? '17:00' : shift.endTime}));
    expect(parseBuildWeekRows('2026-11-30', [...main,...west])).toHaveLength(28);
    expect(main.find(shift=>shift.date==='2026-12-05'&&shift.startTime==='14:00')?.endTime).toBe('20:00');
  });

  it('reopens a saved weekend separately from weekdays and keeps an all-day override', () => {
    const week = '2026-11-30';
    const drafts = Array.from({length:7}, (_, index) => ({
      ...row, date: '2026-12-0'+index, startTime:index===5?'00:00':'08:00', endTime:index===5?'24:00':'16:00',
      remaining:index===6?2:1,
    }));
    drafts[0].date=week;
    expect(privateDraftPatterns(week,drafts)).toEqual([
      {days:[0,1,2,3,4],startTime:'08:00',endTime:'16:00',positionId:'barista',people:1},
      {days:[5],startTime:'00:00',endTime:'24:00',positionId:'barista',people:1},
      {days:[6],startTime:'08:00',endTime:'16:00',positionId:'barista',people:2},
    ]);
  });

  it('replaces the old private spots without borrowing from assignments or request openings', () => {
    const draft = {...existing,id:'private',state:'private' as const,reducible:true,count:2};
    const requests = {...existing,id:'requests',state:'requests' as const,reducible:true};
    const revised = {...row,startTime:'09:00',endTime:'17:00',people:1};
    const result = reviewPrivateDraft([revised],[existing,draft,requests]);
    expect(result.total).toBe(1);
    expect(result.reductions).toEqual([{id:'private',count:2,covered:false}]);
    expect(result.retiredDrafts?.map(item=>item.id)).toEqual(['private']);
  });

  it('keeps distinct positions and rejects 41 spots when saving a draft', () => {
    const old = {...existing,id:'private',state:'private' as const,reducible:true,count:40};
    const revised = {...row,positionId:null,people:40};
    expect(reviewPrivateDraft([revised],[old])).toMatchObject({total:40,reductions:[{id:'private',count:40}]});
    expect(parseBuildWeekRows('2026-11-30',[revised])).toHaveLength(1);
    expect(()=>parseBuildWeekRows('2026-11-30',[{...revised,people:41}])).toThrow('INVALID_WEEK_PLAN');
  });

  it('admits overnight shifts, rejects duplicate staffing rows and keeps the week boundary', () => {
    const late = {...row, date:'2026-12-06', startTime:'20:00', endTime:'02:00'};
    expect(parseBuildWeekRows('2026-11-30', [late])).toEqual([late]);
    expect(() => parseBuildWeekRows('2026-11-30', [late,late])).toThrow();
    expect(() => parseBuildWeekRows('2026-11-30', [{...late,date:'2026-12-07'}])).toThrow();
  });
});
