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
