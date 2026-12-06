import {expect, it} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {AccrualNotice, AccrualAmounts, AccrualEvidence, AccrualRecordedTime, commandFromForm} from './accrual-screen';
const id = '11111111-1111-4111-8111-111111111111';
it('shows a deferred receipt without inventing an amount when the quantity is unavailable', () => {
  const html = renderToStaticMarkup(<AccrualNotice lang="en" result={{kind: 'ready', entries: [], vacationDeferred: true}} />);
  expect(html).toContain('Vacation is deferred');
  expect(html).not.toMatch(/NaN|undefined|\(0 h\)/);
});
it('keeps zero awards, deferred vacation and unknown outcome distinct in both languages', () => {
  for (const lang of ['en', 'es'] as const) {
    const zero = renderToStaticMarkup(
      <AccrualNotice
        lang={lang}
        result={{
          kind: 'saved',
          vacationDeferred: true,
          deferredVacationMinutes: 240,
          entries: [
            {
              policyCode: 'SICK',
              policyId: id,
              qualifyingMinutes: 0,
              awardMinutes: 0,
              changeMinutes: 0,
              ledgerEntryId: null,
            },
          ],
        }}
      />,
    );
    expect(zero).toContain(lang === 'en' ? 'zero award' : 'acumulación de cero');
    expect(zero).toContain(lang === 'en' ? 'Vacation is deferred' : 'vacaciones están diferidas');
    const unknown = renderToStaticMarkup(<AccrualNotice lang={lang} result={{kind: 'unknown'}} />);
    expect(unknown).toContain(lang === 'en' ? 'result is unknown' : 'se conoce el resultado');
    expect(unknown).not.toContain(lang === 'en' ? 'Posting confirmed' : 'Registro confirmado');
    const blocked = renderToStaticMarkup(
      <AccrualNotice
        lang={lang}
        result={{kind: 'review_required', reasons: ['PROBATION_UNRESOLVED', 'CLOSED_YEAR']}}
      />,
    );
    expect(blocked).not.toContain('PROBATION_UNRESOLVED');
    expect(blocked).toContain(lang === 'en' ? 'vesting date' : 'adquisición');
  }
});
it('does not invent attestations or a vesting date and rejects absent minutes', () => {
  const form = new FormData();
  Object.entries({
    reference: 'review-1',
    coverage: 'UNRESOLVED',
    windowMethod: 'UNRESOLVED',
    vacation: id,
    sick: id,
    dayKind: 'UNRESOLVED',
    regularMinutes: '0',
    overtimeMinutes: '0',
    paidBreakMinutes: '0',
    vacationUsedMinutes: '0',
    sickUsedMinutes: '0',
    catastrophicLeaveMinutes: '0',
  }).forEach(([k, v]) => form.set(k, v));
  expect(commandFromForm(form, id)?.evidence).toMatchObject({
    vacationVestsOn: null,
    openingBalancesReconciled: false,
    unresolvedTime: true,
    coverage: 'UNRESOLVED',
    windowMethod: null,
  });
  form.delete('regularMinutes');
  expect(commandFromForm(form, id)).toBeNull();
});

it('formats earned hours, signed balance changes and database timestamps without changing the evidence', () => {
  const receipt = {
    policyCode: 'SICK' as const, policyId: id, policyLabel: 'Sick time', policyRevision: 1,
    qualifyingMinutes: 9600, awardMinutes: 480, changeMinutes: -30, ledgerEntryId: id,
    recordedAt: '2026-11-28 23:24:25.173309+00',
    evidence: {
      reference: 'fictional-review', coverage: 'STANDARD' as const, windowMethod: 'HIRE_ANNIVERSARY' as const,
      vacationVestsOn: '2023-07-01', openingBalancesReconciled: true, unresolvedTime: false,
      regularMinutes: 9600, overtimeMinutes: 0, paidBreakMinutes: 0, vacationUsedMinutes: 0,
      sickUsedMinutes: 0, catastrophicLeaveMinutes: 0, day: {kind: 'FIXED' as const, minutes: 480},
    },
  };
  const original = JSON.stringify(receipt);
  for (const lang of ['en', 'es'] as const) {
    const amounts = renderToStaticMarkup(<AccrualAmounts entries={[receipt]} lang={lang} />);
    expect(amounts).toContain('160 h'); expect(amounts).toContain('8 h'); expect(amounts).toContain('−30 min');
    expect(amounts).not.toContain('9600 min');
    const html = renderToStaticMarkup(<AccrualEvidence receipts={[receipt]} lang={lang} />);
    expect(html).toContain('class="pto-accrual-evidence"');
    expect(html).toContain('<time dateTime="2026-11-28T23:24:25.173Z">');
    expect(html).toContain(lang === 'en' ? 'Nov 28, 2026, 11:24 PM UTC' : '28 nov 2026, 11:24');
    expect(html).toContain(' UTC</time>');
    expect(html).not.toContain(receipt.recordedAt);
    expect(html).toContain(lang === 'en' ? 'Jul 1, 2023' : '1 jul 2023');
    expect(html).toContain('fictional-review');
    expect(html).toContain('9600 min'); // Evidence remains in its original minute units, matching input labels.
    expect(html.match(/<dt>/g)).toHaveLength(11); expect(html.match(/<dd>/g)).toHaveLength(11);
  }
  expect(JSON.stringify(receipt)).toBe(original);
  const offset = renderToStaticMarkup(<AccrualRecordedTime value="2026-11-28T23:30:00-04:00" lang="en" />);
  expect(offset).toContain('Nov 29, 2026, 3:30 AM UTC');
  expect(renderToStaticMarkup(<AccrualRecordedTime value="invalid" lang="en" />)).toBe('Unresolved');
});
