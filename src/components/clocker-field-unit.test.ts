import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from '@rstest/core';

it('scales settings units with the text size on desktop and mobile', () => {
  const css = readFileSync(join(__dirname, '../app/app/settings/settings-b-quantity.css'), 'utf8');
  const unitRules = [...css.matchAll(/\.c-setb-quantity__unit\s*\{([^}]*)\}/g)].map(match => match[1]);
  expect(unitRules).toHaveLength(2);
  expect(unitRules[0]).toContain('font-size: 0.9375rem');
  expect(unitRules[1]).toContain('font-size: 1rem');
  expect(css).toMatch(/align-items:\s*center/);
});
