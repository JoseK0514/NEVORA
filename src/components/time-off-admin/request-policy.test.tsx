import { expect, it, describe } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { RequestPolicyFields } from './request-policy';
import { RequestPaidDetails } from './request-paid-details';
import { requestedPaidMinutes } from './request-policy-model';
import { parsePlanningCommand, parseEmployeePlanning } from '@/lib/employee-planning';
import type { PtoPolicy } from '@/lib/workforce/pto-client';

const policy: PtoPolicy = { id: '11111111-1111-4111-8111-111111111111', code: 'VACATION', label: 'Vacation', revision: 1, enabled: true, fullDayMinutes: 450, earnedMinutesPer100Hours: 0, carryoverCapMinutes: 0 };
const dates = { startDate: '2026-11-27', endDate: '2026-11-30', partial: false, startTime: '09:00', endTime: '12:30' };
const account = { employeeId: 'fictional', checkedOn:'2026-11-25', balances: [{ code: 'VACATION', label: 'Vacation', enabled: true, balanceMinutes: 2400 }], entries: [], historyTruncated: false };
const load = { state: 'ready' as const, policies: [policy], account };

describe('paid request estimate', () => {
  it('includes weekends and both endpoints without applying scheduled-workday assumptions', () => {
    expect(requestedPaidMinutes(dates, 450)).toBe(1800);
    expect(requestedPaidMinutes({ ...dates, startDate: '2026-03-07', endDate: '2026-03-09' }, 480)).toBe(1440);
    expect(requestedPaidMinutes({ ...dates, endDate: dates.startDate }, 450)).toBe(450);
  });
  it('uses the partial interval, permits midnight as its end, and refuses invalid dates and times', () => {
    expect(requestedPaidMinutes({ ...dates, partial: true }, 450)).toBe(210);
    expect(requestedPaidMinutes({ ...dates, partial: true, startTime: '23:30', endTime: '24:00' }, 450)).toBe(30);
    expect(requestedPaidMinutes({ ...dates, startDate: '2026-02-30' }, 450)).toBeNull();
    expect(requestedPaidMinutes({ ...dates, partial: true, endTime: '09:00' }, 450)).toBeNull();
    expect(requestedPaidMinutes({ ...dates, partial: true, endTime: '25:00' }, 450)).toBeNull();
    expect(requestedPaidMinutes({ ...dates, endDate: '2030-12-31' }, 450)).toBeNull();
  });
});

it('shows the selected policy, available, requested, hypothetical remaining and calendar basis in both languages', () => {
  for (const lang of ['en', 'es'] as const) {
    const html = renderToStaticMarkup(<RequestPolicyFields value={policy.id} dates={dates} lang={lang} load={load} onChange={() => {}} retry={() => {}} />);
    for (const text of ['name="ptoPolicyId"', 'selected=""', 'Vacation', '40 h', '30 h', '10 h', '7 h 30 min']) expect(html).toContain(text);
    expect(html).toContain('dateTime="2026-11-25"');
    expect(html).toContain(lang === 'en' ? 'Balance checked on' : 'Balance consultado el');
    expect(html).toContain(lang === 'en' ? 'including weekends and holidays' : 'incluidos fines de semana y feriados');
    expect(html).toContain(lang === 'en' ? 'Pending requests do not reserve time' : 'Las solicitudes pendientes no reservan tiempo');
  }
});

it('does not invent a balance or negative approved balance and offers recovery for a failed read', () => {
  const draw = (value: Parameters<typeof RequestPolicyFields>[0]['load']) => renderToStaticMarkup(<RequestPolicyFields value={policy.id} dates={dates} lang="en" load={value} onChange={() => {}} retry={() => {}} />);
  expect(draw({ ...load, account: { ...account, balances: [] } })).toContain('Available now: —');
  const low = draw({ ...load, account: { ...account, balances: [{ ...account.balances[0], balanceMinutes: 60 }] } });
  expect(low).toContain('too low to approve'); expect(low).not.toContain('Balance if approved');
  const failed = draw({ state: 'failed' }); expect(failed).toContain('Try again'); expect(failed).not.toContain('Available now: 0');
  expect(draw({ state: 'loading' })).toContain('Checking paid time');
});

it('preserves the selected policy through the existing planning command and rejects malformed identity', () => {
  const command = { kind: 'request', requestId: '22222222-2222-4222-8222-222222222222', startDate: dates.startDate, endDate: dates.endDate, startTime: null, endTime: null, note: '', ptoPolicyId: policy.id };
  expect(parsePlanningCommand(command)).toEqual(command);
  expect(parsePlanningCommand({ ...command, ptoPolicyId: 'wrong' })).toBeNull();
});

it('shows the captured charge, historical full-day basis, owner approval and confirmed deduction without recomputing', () => {
  const request = { ptoPolicyId: policy.id, ptoPolicyLabel: 'Original policy', ptoMinutes: 900, ptoFullDayMinutes: 450, status: 'PENDING', ownerReviewRequired: true };
  const html = renderToStaticMarkup(<RequestPaidDetails request={request} lang="en" />);
  expect(html).toContain('Original policy'); expect(html).toContain('15 h'); expect(html).toContain('7 h 30 min'); expect(html).toContain('An Owner must review');
  const approved = renderToStaticMarkup(<RequestPaidDetails request={{ ...request, status: 'APPROVED' }} lang="en" />);
  expect(approved).toContain('Deducted on approval'); expect(approved).not.toContain('must review');
  const es = renderToStaticMarkup(<RequestPaidDetails request={request} lang="es" />);
  expect(es).toContain('Un dueño debe revisar'); expect(es).toContain('incluidos fines de semana y feriados');
});

it('accepts bounded historical policy metadata in the employee read and rejects malformed metadata', () => {
  const request = { id: 'r1', startDate: dates.startDate, endDate: dates.endDate, startTime: null, endTime: null, note: null, status: 'PENDING', createdAt: '2026-11-01T12:00:00Z', reviewedAt: null, reviewer: null, ptoPolicyId: policy.id, ptoMinutes: 1800, ptoPolicyLabel: policy.label, ptoFullDayMinutes: policy.fullDayMinutes };
  const snapshot = { state: 'ready', kind: 'planning', view: 'timeoff', authority: 'a'.repeat(64), observedAt: '2026-11-01T12:00:00Z', validForMs: 45000, timeZone: 'America/Puerto_Rico', enabled: true, selection: 'list', data: { requests: [request] } };
  expect(parseEmployeePlanning(snapshot).state).toBe('ready');
  expect(parseEmployeePlanning({ ...snapshot, data: { requests: [{ ...request, ptoFullDayMinutes: 0 }] } }).state).toBe('unavailable');
});

it('does not claim a cancelled pending request returned a balance it never used', () => {
  const html = renderToStaticMarkup(<RequestPaidDetails request={{ ptoPolicyId: policy.id, ptoMinutes: 480, status: 'CANCELLED' }} lang="en" />);
  expect(html).toContain('Requested charge: 8 h'); expect(html).not.toContain('Returned'); expect(html).not.toContain('Deducted');
});

it('shows the restored hours only after a paid approval was cancelled', () => {
  const request={ptoPolicyId:policy.id,ptoMinutes:480,status:'CANCELLED',cancelledAt:'2026-11-04T12:00:00Z'};
  expect(renderToStaticMarkup(<RequestPaidDetails request={request} lang="en"/>)).toContain('Returned to balance: 8 h');
  expect(renderToStaticMarkup(<RequestPaidDetails request={request} lang="es"/>)).toContain('Devuelto al balance: 8 h');
});

it('shows distinct sign-in and permission recovery without stale balance data in both languages', () => {
  for (const lang of ['en', 'es'] as const) {
    for (const state of ['signed_out', 'denied'] as const) {
      const html = renderToStaticMarkup(<RequestPolicyFields value={policy.id} dates={dates} lang={lang} load={{ state }} onChange={() => {}} retry={() => {}} />);
      expect(html).not.toContain('40 h');
      expect(html).not.toContain(lang === 'en' ? 'Available now' : 'Disponible ahora');
      expect(html).not.toContain(lang === 'en' ? 'Try again' : 'Intentar de nuevo');
      if (state === 'signed_out') {
        expect(html).toContain('href="/login"');
        expect(html).toContain(lang === 'en' ? 'Sign in again' : 'Iniciar sesión de nuevo');
      } else {
        expect(html).not.toContain('href="/login"');
        expect(html).toContain(lang === 'en' ? 'Ask an Owner to check your access' : 'Pide al dueño que revise tu acceso');
      }
    }
  }
});

it('preserves the unpaid option on transient failure and does not claim a retained paid policy was removed', () => {
  const unpaid = renderToStaticMarkup(<RequestPolicyFields value="" dates={dates} lang="en" load={{ state: 'failed' }} onChange={() => {}} retry={() => {}} />);
  expect(unpaid).toContain('<option value="" selected="">No paid-time balance</option>');
  expect(unpaid).toContain('Try again');
  expect(unpaid).not.toMatch(/<select[^>]*disabled/);
  const paid = renderToStaticMarkup(<RequestPolicyFields value={policy.id} dates={dates} lang="en" load={{ state: 'failed' }} onChange={() => {}} retry={() => {}} />);
  expect(paid).toContain('Selected policy not checked');
  expect(paid).not.toContain('no longer available');
});

// W1-G (Dec 2, 2026): with no paid-time option in NEVORA, one sentence answers "is this paid?" in place of the menu
// and its three lines; it claims only what NEVORA knows and never says "unpaid".
it('replaces the empty paid-time menu with one sentence when the company has no paid-time options', () => {
  for (const lang of ['en', 'es'] as const) {
    const html = renderToStaticMarkup(<RequestPolicyFields value="" dates={dates} lang={lang} load={{ ...load, policies: [] }} onChange={() => {}} retry={() => {}} />);
    expect(html).not.toContain('<select');
    expect(html).toContain('<input type="hidden" name="ptoPolicyId" value=""/>');
    expect(html).toContain(lang === 'en'
      ? 'Your workplace doesn’t track paid time off in NEVORA, so ask your manager if this time is paid.'
      : 'Tu trabajo no registra días libres pagados en NEVORA, así que pregúntale a tu gerente si te pagan este tiempo.');
    for (const old of ['No paid-time balance', 'No paid-time policies', 'Paid time<', 'Sin usar un balance pagado', 'No hay políticas', 'No se descuenta']) expect(html).not.toContain(old);
    expect(html.toLowerCase()).not.toMatch(/unpaid|no pagad/);
  }
  // A policy exists: the menu and its lines are unchanged.
  const paid = renderToStaticMarkup(<RequestPolicyFields value="" dates={dates} lang="en" load={load} onChange={() => {}} retry={() => {}} />);
  expect(paid).toContain('<option value="" selected="">No paid-time balance</option>'); expect(paid).toContain('No paid-time balance is charged.');
  expect(paid).not.toContain('doesn’t track paid time off');
});
