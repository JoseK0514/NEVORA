import { afterEach, describe, expect, it, rs } from '@rstest/core';
import { communicationIntentAllowedSql } from '../communications/sql';
import { activePresentationSql, readActivePresentation, updatesActivationHeld, updatesActivationSql } from './service';

const endpoint = 'ep-raspy-water-bc43f4oj.c-16.us-east-1.aws.neon.tech';
const preview = {
  VERCEL_ENV: 'preview',
  VERCEL_PROJECT_ID: 'prj_gGWZI2AJQoCXuvxCZhU67JHeToCK',
  VERCEL_GIT_COMMIT_REF: 'nevora-fuel-demo',
  NEVORA_WORKSPACE_MODE: 'single_company',
  NEVORA_FUEL_COMMUNICATIONS_PREVIEW: '1',
  DATABASE_URL: 'postgresql://installer@' + endpoint + '/fuel_demo_20261201?sslmode=require',
  NEVORA_APP_DATABASE_URL: 'postgresql://app@ep-raspy-water-bc43f4oj-pooler.c-16.us-east-1.aws.neon.tech/fuel_demo_20261201?sslmode=require',
};

function stagePreview(overrides: Partial<typeof preview> = {}) {
  for (const [key, value] of Object.entries({ ...preview, ...overrides })) rs.stubEnv(key, value);
}
afterEach(() => { rs.unstubAllEnvs(); });

describe('Fuel hosted communications activation', () => {
  it('requires database approval for the exact Fuel Preview and keeps hosted push closed', async () => {
    stagePreview();
    expect(updatesActivationSql('$1')).toContain('public.nevora_fuel_communications_preview($1)');
    expect(activePresentationSql('$1')).not.toContain('nevora_fuel_communications_preview');
    const statements: string[] = [];
    expect(await updatesActivationHeld({
      query: async <T,>(query: { text: string }) => {
        statements.push(query.text);
        return [{ live: false }] as T[];
      },
      transaction: async () => [],
    })).toBe(true);
    expect(statements[0]).toContain('public.nevora_fuel_communications_preview(NULL)');
    expect(communicationIntentAllowedSql()).not.toContain('nevora_fuel_communications_preview');
  });

  it.each([
    ['without an opt-in', { NEVORA_FUEL_COMMUNICATIONS_PREVIEW: '' }],
    ['in production', { VERCEL_ENV: 'production' }],
    ['on another branch', { VERCEL_GIT_COMMIT_REF: 'development' }],
    ['in another Vercel project', { VERCEL_PROJECT_ID: 'prj_other' }],
    ['with isolated tenant routing', { NEVORA_WORKSPACE_MODE: 'isolated' }],
    ['with another legacy database', { DATABASE_URL: 'postgresql://installer@' + endpoint + '/nevora_other' }],
    ['with another runtime endpoint', { NEVORA_APP_DATABASE_URL: 'postgresql://app@ep-other.c-16.us-east-1.aws.neon.tech/fuel_demo_20261201' }],
  ] satisfies [string, Partial<typeof preview>][])('preserves the local-only predicate %s', (_label, overrides) => {
    stagePreview(overrides);
    expect(updatesActivationSql('$1')).toContain('fuel-phase3-disposable');
    expect(updatesActivationSql('$1')).not.toContain('nevora_fuel_communications_preview');
  });

  it('keeps Updates off when an opted-in Preview has no activation migration yet', async () => {
    stagePreview();
    const presentation = await readActivePresentation('fuel', {
      query: async <T,>(q: { text: string }) => {
        if (q.text.includes('"updatesLive"')) throw Object.assign(new Error('undefined function'), { code: '42883' });
        return [{ revision: null, settings: null }] as T[];
      },
      transaction: async () => [],
    });
    expect(presentation.modules.updates).toBe(false);
  });
});
