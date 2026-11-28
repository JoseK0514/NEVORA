import {expect, it} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {AccrualNotice, commandFromForm} from './accrual-screen';
const id = '11111111-1111-4111-8111-111111111111';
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
