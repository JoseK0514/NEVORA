import { createElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, rs } from '@rstest/core';
import { adpRunColumns, adpRunPaidColumns, assertReviewedPaidProfile, neutralProfile, parseExportProfile, type ExportProfile } from '@/lib/payroll-export/model';
import { PayrollExportMapping } from './payroll-export-mapping';
import { copy } from './payroll-export-mapping-copy';

const language = rs.hoisted(() => ({ value: 'en' as 'en' | 'es' }));
rs.mock('@/lib/i18n/portal-lang', () => ({ usePortalLang: () => language.value }));
const savedAdp = (paid = false): ExportProfile => ({ ...neutralProfile(), format: 'ADP_RUN_GENERIC_V1', dateFormat: 'US', hourDecimals: 2,
  columns: (paid ? adpRunPaidColumns : adpRunColumns)('FICTIONAL', 'W', 'TEST', 'TEST'), employeeMappings: [{ employeeId: 'E', providerEmployeeId: '001' }] });
const props = (draft = neutralProfile()) => ({ draft, payToolsEnabled: true, setDraft: rs.fn(), cards: [], reviewed: true, setReviewed: rs.fn(), disabled: false, save: rs.fn() });
function nodes(value: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as ReactElement<Record<string, unknown>>;
  return [node, ...nodes(node.props.children as ReactNode)];
}
it.each(['en', 'es'] as const)('does not offer the unsavable ADP starter in a new %s mapping', lang => {
  language.value = lang;
  const html = renderToStaticMarkup(createElement(PayrollExportMapping, props()));
  expect(html).not.toContain('<option value="ADP_RUN_GENERIC_V1"');
  expect(html).toContain('<option value="CUSTOM_CSV" selected=""');
  expect(html).toContain(lang === 'en' ? 'neutral CSV' : 'CSV neutral');
});
it('preserves custom recorded-time mapping review and save', () => {
  language.value = 'en';
  const input = props();
  const tree = PayrollExportMapping(input);
  const save = nodes(tree).find(node => node.type === 'button' && node.props.children === copy.en.saveMappingProfile)!;
  expect(save.props.disabled).toBe(false);
  (save.props.onClick as () => void)();
  expect(input.save).toHaveBeenCalledOnce();
  expect(parseExportProfile(input.draft)).toEqual(neutralProfile());
});
it.each([false, true])('retains the saved ADP layout and its actual hours source (paid=%s)', paid => {
  language.value = 'en';
  const input = props(savedAdp(paid)), before = JSON.stringify(input.draft);
  const html = renderToStaticMarkup(createElement(PayrollExportMapping, input));
  expect(html).toContain('<option value="ADP_RUN_GENERIC_V1" selected=""');
  expect(html).toContain(`<option value="${paid ? 'paidHours' : 'recordedHours'}" selected=""`);
  expect(JSON.stringify(input.draft)).toBe(before);
  expect(input.setDraft).not.toHaveBeenCalled();
  expect(parseExportProfile(input.draft)).toEqual(input.draft);
  if (paid) expect(() => assertReviewedPaidProfile(input.draft)).not.toThrow();
  else expect(() => assertReviewedPaidProfile(input.draft)).toThrow();
});

it.each(['en','es'] as const)('keeps a neutral %s file layout usable without directions to a hidden pay tool', lang => {
  language.value = lang;
  const html = renderToStaticMarkup(createElement(PayrollExportMapping, {...props(), payToolsEnabled: false}));
  expect(html).toContain(lang === 'en' ? 'Destination system' : 'Sistema de destino');
  expect(html).not.toMatch(/Payroll product|payroll system|Paid time export|Producto o edición de nómina|sistema de nómina|horas pagadas/i);
  expect(html).toContain(copy[lang].saveMappingProfile);
});
