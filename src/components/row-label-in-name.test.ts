import { readFileSync } from 'node:fs';
import { describe, expect, it } from '@rstest/core';

/* WCAG 2.5.3 Label in Name (Dec 1, 2026): these linked rows are named by what they show. Each one used to pass a
 * `label` that became an aria-label differing from the visible words ("Open schedule, couldn't check", "All time off
 * requests", "Request a correction" without "Something wrong?"), which axe reports as label-content-name-mismatch. */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('linked rows take their accessible name from their visible text', () => {
  it('Employee Home source rows (Corp, quiet and Direction B) set no differing label', () => {
    expect(read('./employee-home-corp.tsx')).not.toMatch(/openWithState/);
    expect(read('./employee-home-quiet.tsx')).not.toMatch(/openWithState/);
    expect(read('./employee-b/home-b.tsx')).not.toMatch(/openSource/);
  });
  it('the Time correction row is named by its visible line', () => {
    expect(read('./employee-mobile/hours-corp.tsx')).not.toMatch(/<CorpRow href=\{fix\} label=/);
  });
  it('the manager inbox More rows are named by their titles', () => {
    expect(read('./manager-inbox-corp.tsx')).not.toMatch(/label=\{c\.(allTimeOffLabel|allShiftRequestsLabel|laterLabel)\}/);
  });
  it('the kit gallery sample rows are named by their content', () => {
    expect(read('./ui-preview/kit-preview.tsx')).not.toMatch(/href=\{sample\}\s*label=/);
  });
});
