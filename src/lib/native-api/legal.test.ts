import {expect, it} from '@rstest/core';
import {POLICY_FACTS, POLICY_VERSION, PRIVACY, TERMS} from '@/lib/legal/policies';
import {nativeLegalSlug, projectLegalDocument} from './legal';

it('sends the same sections the web renders, with facts filled in and links kept', () => {
  const doc = projectLegalDocument('privacy');
  expect(doc).toMatchObject({slug: 'privacy', title: PRIVACY.title, effectiveDate: POLICY_FACTS.EFFECTIVE_DATE, version: POLICY_VERSION});
  expect(doc.sections.map(section => section.heading)).toEqual(PRIVACY.sections.map(section => section.heading));
  const runs = doc.sections.flatMap(section => section.blocks).flatMap(block => block.kind === 'paragraph' ? block.runs : block.items.flat());
  expect(runs.every(run => typeof run.text === 'string' && run.text.length > 0)).toBe(true);
  expect(runs).toContainEqual({text: 'support@thevelani.com', href: 'mailto:support@thevelani.com'});
  expect(JSON.stringify(doc)).not.toContain('[CONFIRM_');
  const terms = projectLegalDocument('terms');
  expect(terms.sections).toHaveLength(TERMS.sections.length);
  expect(JSON.stringify(terms)).toContain(POLICY_FACTS.BUSINESS_CONTACT_DETAILS!);
});

it('marks a fact with no value the way the web does, and dates only the dated documents', () => {
  const facts = {...POLICY_FACTS, BUSINESS_CONTACT_DETAILS: null, EFFECTIVE_DATE: null};
  expect(JSON.stringify(projectLegalDocument('terms', facts))).toContain('[CONFIRM_BUSINESS_CONTACT_DETAILS]');
  expect(projectLegalDocument('terms', facts).effectiveDate).toBe('[CONFIRM_EFFECTIVE_DATE]');
  expect(projectLegalDocument('support').effectiveDate).toBeNull();
});

it('knows only the four public documents', () => {
  expect(['privacy', 'terms', 'support', 'account-deletion'].map(nativeLegalSlug)).toEqual(['privacy', 'terms', 'support', 'account-deletion']);
  expect(nativeLegalSlug('../privacy')).toBeNull();
  expect(nativeLegalSlug('cookies')).toBeNull();
});
