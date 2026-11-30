import { expect, it } from '@rstest/core';
import { payrollExportAvailability } from './payroll-export-availability';
import { copy as period } from './payroll-period-close-copy';
import { copy as mapping } from './payroll-export-mapping-copy';
import { copy as exports } from './payroll-export-copy';

it('describes time exports without assuming a company payroll process in either language', () => {
  for (const lang of ['en', 'es'] as const) {
    expect(mapping[lang].columnsYourPayrollProviderNeeds).toBe(lang === 'en' ? 'Choose the columns for your file' : 'Elige las columnas del archivo');
    expect(payrollExportAvailability[lang].title).toBe(lang === 'en' ? 'Time exports are unavailable' : 'Las exportaciones de tiempo no están disponibles');
    expect(period[lang].whoSInThisPayroll).toBe(lang === 'en' ? 'Who’s included this period' : 'A quiénes incluye este período');
    const text = [payrollExportAvailability[lang].line, period[lang].chooseWhatToDoWithEachPersonForThisPeriod,
      period[lang].savedNEVORACanTConfirmYourProviderImportedIt, period[lang].nevoraIsnTConnectedToYourProviderSoItCan,
      period[lang].referenceReportedByAManagerNotConfirmedByTheProvider,
      exports[lang].exportsEveryFinalizedTimecardTheFirst100HoursIncludeBreaks,
      exports[lang].exportsEveryFinalizedTimecardHoursIncludeBreaksYourPayrollSystem].join(' ');
    expect(text).not.toMatch(/payroll|provider|nómina|proveedor/i);
    expect(exports[lang].exportsEveryFinalizedTimecardTheFirst100HoursIncludeBreaks).toContain('100');
    expect(exports[lang].exportsEveryFinalizedTimecardHoursIncludeBreaksYourPayrollSystem).toContain(lang === 'en' ? 'Hours include breaks' : 'Las horas incluyen los descansos');
    expect(period[lang].includeTheirFinalizedHours).toContain(lang === 'en' ? 'finalized hours' : 'horas finalizadas');
    expect(period[lang].adpRUNFilesCanTIncludeInactiveAccountsUseThe).toContain('ADP RUN');
    expect(period[lang].referenceReportedByAManagerNotConfirmedByTheProvider).toContain('{reference}');
  }
});
