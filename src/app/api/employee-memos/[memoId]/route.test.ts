import { expect, it, rs } from '@rstest/core';

rs.mock('@/lib/auth/session', () => ({ readSessionMutationProof: async () => { throw new Error('session store down'); } }));
rs.mock('@/lib/i18n/page-lang.server', () => ({ readPageLang: async () => 'en' }));
rs.mock('@/lib/employee-view-authority.server', () => ({ employeeViewAuthority: () => 'x' }));
rs.mock('@/lib/employee-memos/service.server', () => ({
  employeeMemosEnabled: () => true, readMemo: async () => null, canReadEmployeeMemo: async () => false,
}));

const { GET } = await import('./route');
const memoId = '11111111-1111-4111-8111-111111111111';

it('answers a failed memo download with a clean private 503, never a raw 500', async () => {
  const response = await GET(new Request('https://nevora.test/api/employee-memos/' + memoId), { params: Promise.resolve({ memoId }) });
  expect(response.status).toBe(503);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('content-type')).toContain('application/json');
  expect(await response.json()).toEqual({ state: 'unavailable', message: 'The memo couldn’t be downloaded. Try again.' });
});

it('still answers 404 for an id that is not a memo id', async () => {
  const response = await GET(new Request('https://nevora.test/api/employee-memos/nope'), { params: Promise.resolve({ memoId: 'nope' }) });
  expect(response.status).toBe(404);
});
