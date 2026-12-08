import { expect, it, rs } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { OpenShiftBoard, openShiftFeedback } from './open-shift-board';

rs.mock('./actions', () => ({ submitOpenShift: rs.fn() }));

it('shows a standard empty card on the worker board when there are no claimable postings', () => {
  const html = renderToStaticMarkup(<OpenShiftBoard actorId="fictional-worker" management={false} postId="fictional-post" shifts={[]} locations={[]} positions={[]} />);
  expect(html).toMatch(/class="c-card[^"]*"[^>]*><div class="b-statecard" data-kind="empty"/);
  expect(html).toContain('There are no posted shifts you can claim right now.');
  expect(html).not.toContain('class="q-help"');
});

it('lists claimable postings as kit rows with one quiet Claim each, not the older quiet list', () => {
  const shift = { id: 'fictional-posting', date: '2026-11-25', startTime: '07:00', endTime: '15:00', locationName: 'Condado', positionName: 'Barista', state: 'open' };
  const html = renderToStaticMarkup(<OpenShiftBoard actorId="fictional-worker" management={false} postId="fictional-post" shifts={[shift as never]} locations={[]} positions={[]} />);
  expect(html).toContain('Shifts you can claim');
  expect(html).toContain('7:00 AM – 3:00 PM');
  expect(html.match(/>Claim</g)).toHaveLength(1);
  expect(html).toContain('b-btn b-btn--quiet b-rowact');
  expect(html).not.toMatch(/class="q-/);
});

it('explains closed intake even when a workplace has eligible positions and locations', () => {
  const html = renderToStaticMarkup(<OpenShiftBoard actorId="owner" management intakeOpen={false} postId="post" shifts={[]} locations={[{id:'one',name:'Condado'}]} positions={[{id:'role',name:'Barista'}]} />);
  expect(html).toContain('New open shift postings are turned off');
  expect(html).not.toContain('Add an active position');
});
it('explains a conflicting claim in the signed-in language', () => {
  const result = {state:'ineligible',id:'post',reason:'SHIFT_OVERLAP'} as const;
  expect(openShiftFeedback(result,'es')).toContain('Ya tienes un turno');
  expect(openShiftFeedback(result,'en')).toContain('already');
});

it('keeps posting behind an explicit disclosure with schedule defaults and original command identity', () => {
  const html = renderToStaticMarkup(<OpenShiftBoard actorId="owner" management postId="stable-post" shifts={[]} locations={[{id:'one',name:'Condado'}]} positions={[{id:'role',name:'Barista'}]} defaults={{locationId:'one',date:'2030-10-09'}} />);
  expect(html).toMatch(/<details[^>]*><summary[^>]*>Post an open shift<\/summary>/);
  expect(html).not.toMatch(/<details[^>]*\sopen/);
  expect(html).toContain('<option value="one" selected="">Condado</option>');
  expect(html).toMatch(/name="date"[^>]*value="2030-10-09"/);
  expect(html).toContain('name="id" value="stable-post"');
});

// Dec 8, 2026 (Open shifts on iPhone and web): a claim waiting for the Owner comes first, with who took it and the week to
// publish; a filled posting says who took it.
const posting = (id: string, extra: Record<string, unknown> = {}) => ({ id, date: '2026-12-11', startTime: '15:00', endTime: '21:00',
  locationId: 'l', locationName: 'Condado', positionId: 'p', positionName: 'Barista', state: 'open', ...extra });

it('puts claims waiting for the Owner first, each with the claimant and a link to publish that week', () => {
  const shifts = [posting('a'), posting('b', { state: 'filled', pendingOwnerConfirmation: true, claimant: { id: '6', name: 'Sofía Marrero' } }),
    posting('c', { date: '2026-12-08', state: 'filled', claimant: { id: '2', name: 'Luis Ortiz' } })];
  const html = renderToStaticMarkup(<OpenShiftBoard actorId="owner" management postId="post" shifts={shifts as never} locations={[{id:'l',name:'Condado'}]} positions={[{id:'p',name:'Barista'}]} />);
  expect(html.indexOf('Waiting for you')).toBeLessThan(html.indexOf('Shift postings'));
  expect(html).toContain('Sofía Marrero');
  expect(html).toContain('They claimed these shifts. Publishing the week confirms them');
  expect(html).toContain('href="/app/schedule/publish?week=2026-12-07"');
  expect(html).toContain('aria-label="Review and publish the week of Fri, Dec 11 · 3:00 PM – 9:00 PM, claimed by Sofía Marrero"');
  expect(html).toContain('Taken by Luis Ortiz');
  expect(html).not.toContain('Pending Owner confirmation');
  // The waiting claim isn't listed again among the postings, and the card counts only the other two.
  expect(html.match(/Sofía Marrero/g)).toHaveLength(2);
  expect(html).toMatch(/id="open-shift-postings"[\s\S]*?>2</);
});

it('shows only the waiting card when every posting waits for the Owner, without the empty note', () => {
  const html = renderToStaticMarkup(<OpenShiftBoard actorId="owner" management postId="post" shifts={[posting('b', { state: 'filled', pendingOwnerConfirmation: true })] as never} locations={[{id:'l',name:'Condado'}]} positions={[{id:'p',name:'Barista'}]} />);
  expect(html).toContain('Waiting for you');
  expect(html).toContain('Someone');
  expect(html).not.toContain('No posted shifts at your locations yet.');
});
