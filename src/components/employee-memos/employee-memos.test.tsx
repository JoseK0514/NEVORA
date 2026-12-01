import { expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { employeeMemoChip, memoDate, type MemoSummary } from '@/lib/employee-memos/model';
import { EmployeeMemoShell } from './workspace';

const memo: MemoSummary = {
  id: '11111111-1111-4111-8111-111111111111', revision: 1, employeeId: 'QAMEMO', recipient: 'Ana Rivera', subject: 'Late arrival on Monday',
  incidentDate: '2026-11-28', updatedAt: '2026-12-01T22:12:00Z', issuedAt: '2026-12-01T22:12:00Z', issuedZone: 'America/Puerto_Rico',
  state: 'issued', receipt: null, viewed: true, restricted: false, replaced: false, responseWaiting: false, reviewPending: false, attendanceChanged: false,
};

it.each([
  ['en', null, 'Needs your acknowledgement', 'amber'],
  ['es', null, 'Necesita tu confirmación', 'amber'],
  ['en', 'acknowledged', 'Acknowledged', 'green'],
  ['es', 'acknowledged', 'Recibo confirmado', 'green'],
  ['en', 'declined', 'Declined', 'grey'],
] as const)('labels the memo from the Employee’s side (%s, %s)', (lang, receipt, label, tone) => {
  expect(employeeMemoChip({ ...memo, receipt }, lang)).toEqual({ label, tone });
});

it('says Responded only when the events hold a response, and keeps closed memos in their own words', () => {
  expect(employeeMemoChip({ ...memo, receipt: 'declined', events: [{ kind: 'declined' }, { kind: 'response' }] }, 'en')).toEqual({ label: 'Responded', tone: 'grey' });
  expect(employeeMemoChip({ ...memo, state: 'withdrawn' }, 'en')).toEqual({ label: 'Withdrawn', tone: 'grey' });
  expect(employeeMemoChip({ ...memo, viewed: false }, 'en').label).not.toBe('Sent');
});

it('writes Spanish memo dates with the es locale and a 12-hour time, never 12/01/2026', () => {
  expect(memoDate('2026-12-01T22:12:00Z', 'es', 'America/Puerto_Rico')).toBe('1 dic 2026');
  expect(memoDate('2026-12-01T22:12:00Z', 'es', 'America/Puerto_Rico', true)).toBe('1 dic 2026, 6:12 p. m.');
  expect(memoDate('2026-12-01T22:12:00Z', 'en', 'America/Puerto_Rico', true)).toBe('Dec 1, 2026, 6:12 PM');
});

it('draws the Employee memo pages in the Direction B sub-page frame, with the cards kept under the band', () => {
  const html = renderToStaticMarkup(<EmployeeMemoShell lang="en" title="My memos" back={{ href: '/app/profile#profile-memos', label: 'Profile' }}><section className="c-card">Card</section></EmployeeMemoShell>);
  expect(html).toContain('class="c-page memo-page memo-page--employee em-account c-page--narrow"');
  expect(html).toMatch(/<div class="b-screen b-screen--back"><header class="b-hero">/);
  expect(html).toContain('href="/app/profile#profile-memos"');
  expect(html).toMatch(/<h1 id="b-memo-title" tabindex="-1">My memos<\/h1>/);
  expect(html).toContain('<div class="b-keep eb-keep memo-keep"><section class="c-card">Card</section></div>');
  expect(html).not.toContain('memo-mobile-header');
});
