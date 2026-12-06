import { expect, it } from '@rstest/core';
import { copy } from './page-copy';
import { ownerHubCopy } from './owner-hub-copy';

const placeholders = (text: string) => [...new Set(text.match(/\{[A-Za-z]\w*\}/g) ?? [])].sort();

it('has matching keys and placeholders in both languages', () => {
  expect(Object.keys(copy.es).sort()).toEqual(Object.keys(copy.en).sort());
  const english: Record<string, string> = copy.en;
  for (const [key, spanish] of Object.entries(copy.es)) {
    expect(placeholders(spanish), key).toEqual(placeholders(english[key]));
  }
});


it('keeps the Owner workspace bilingual', () => {
  expect(Object.keys(ownerHubCopy.es).sort()).toEqual(Object.keys(ownerHubCopy.en).sort());
  for (const value of Object.values(ownerHubCopy.es)) expect(value.length).toBeGreaterThan(0);
});
