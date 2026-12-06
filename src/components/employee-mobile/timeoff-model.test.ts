import {expect, it} from '@rstest/core';
import {endForLeaveStart, timeOffRows} from './timeoff-model';

it('keeps the original single-day intent when choosing or correcting the start', () => {
  expect(endForLeaveStart('', '', '2030-07-16')).toBe('2030-07-16');
  expect(endForLeaveStart('2030-07-16', '2030-07-16', '2030-07-14')).toBe('2030-07-14');
  expect(endForLeaveStart('2030-07-16', '2030-07-16', '')).toBe('');
});

it('retains a multi-day end until the new start would put the end in the past', () => {
  expect(endForLeaveStart('2030-07-16', '2030-07-19', '2030-07-14')).toBe('2030-07-19');
  expect(endForLeaveStart('2030-07-16', '2030-07-19', '2030-07-18')).toBe('2030-07-19');
  expect(endForLeaveStart('2030-07-16', '2030-07-19', '2030-07-20')).toBe('2030-07-20');
});

it('shows pending leave soonest first, then decisions by the most recent recorded event', () => {
  const early = {startDate:'2030-07-19', status:'PENDING'};
  const late = {startDate:'2030-07-21', status:'PENDING'};
  const approved = {startDate:'2030-07-12', status:'APPROVED', reviewedAt:'2030-07-05T10:00:00Z'};
  const cancelled = {startDate:'2030-07-09', status:'CANCELLED', reviewedAt:'2030-07-01T18:00:00Z', cancelledAt:'2030-07-06T18:00:00Z'};
  const rows = [late, approved, cancelled, early];
  expect(timeOffRows(rows,'all')).toEqual([early, late, cancelled, approved]);
  expect(timeOffRows(rows,'waiting')).toEqual([early, late]);
  expect(timeOffRows(rows,'decided')).toEqual([cancelled, approved]);
  expect(timeOffRows([], 'all')).toEqual([]);
});
