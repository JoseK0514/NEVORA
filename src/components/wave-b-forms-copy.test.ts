import { expect, it } from '@rstest/core';
import { copy } from './wave-b-forms-copy';

const placeholders = (text: string) => [...new Set(text.match(/\{[A-Za-z]\w*\}/g) ?? [])].sort();

it('has matching keys and placeholders in both languages', () => {
  expect(Object.keys(copy.es).sort()).toEqual(Object.keys(copy.en).sort());
  const english: Record<string, string> = copy.en;
  for (const [key, spanish] of Object.entries(copy.es)) {
    expect(placeholders(spanish), key).toEqual(placeholders(english[key]));
  }
});

it('keeps the inline and redirect midnight guidance consistent in both languages',async()=>{
 const {scheduleWords}=await import('@/app/app/schedule/schedule-copy');
 for(const lang of ['en','es'] as const){
  expect(scheduleWords(lang).rules.errors.overnight_window).toBe(copy[lang].splitOvernightCoverage);
 }
 expect(copy.en.splitOvernightCoverage).toContain('on the next day');
 expect(copy.es.splitOvernightCoverage).toContain('del día siguiente');
});
