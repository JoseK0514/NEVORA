import { expect, it, rs } from '@rstest/core';

rs.mock('server-only', () => ({}));
const { retryDelayMinutes, sendClosureNotices } = await import('./notices.server');

type Statement = { text: string; values: unknown[] };
const notice = (over: Record<string, unknown> = {}) => ({ closure_id: 'c1', employee_id: 'LUIS', attempts: 1, email: 'luis@example.test',
  first_name: 'Luis', company: 'Costa Café', time_zone: 'America/Puerto_Rico', ...over });
const executor = (claimed: unknown[]) => {
  const query = rs.fn(async (s: Statement) => (s.text.includes('WITH due') ? claimed : []));
  return { query, transaction: rs.fn(), updates: () => query.mock.calls.slice(1).map(([s]) => (s as Statement).text.match(/SET (state = '\w+'|lease_until = NULL, next_attempt_at)/)?.[1]) };
};

// Company closure (Jose, Dec 5, 2026): one bilingual email per employee, leased, retried with a growing wait.
it('sends each leased notice once, skips people without an address, and marks each result', async () => {
  const send = rs.fn(async () => undefined);
  const ex = executor([notice(), notice({ employee_id: 'ANA', email: null })]);
  expect(await sendClosureNotices({ origin: 'http://localhost:3000', send }, ex as never)).toEqual({ sent: 1, skipped: 1, failed: 0 });
  expect(send).toHaveBeenCalledTimes(1);
  const [to, message] = send.mock.calls[0] as unknown as [string, { subject: string; text: string }];
  expect(to).toBe('luis@example.test');
  expect(message.subject).toContain('Costa Café closed its NEVORA account');
  expect(message.subject).toContain('Costa Café cerró su cuenta de NEVORA'); expect(message.text).toContain('Costa Café dejó de usar NEVORA');
  expect(message.text).toContain('support@thevelani.com');
  expect(ex.updates()).toEqual(["state = 'sent'", "state = 'skipped'"]);
});

it('waits longer after each failure and gives up after five attempts', async () => {
  const send = rs.fn(async () => { throw Error('smtp down'); });
  const ex = executor([notice({ attempts: 2 }), notice({ employee_id: 'ANA', attempts: 5 })]);
  expect(await sendClosureNotices({ origin: 'http://localhost:3000', send }, ex as never)).toEqual({ sent: 0, skipped: 0, failed: 1 });
  expect(ex.updates()).toEqual(['lease_until = NULL, next_attempt_at', "state = 'failed'"]);
  expect((ex.query.mock.calls[1][0] as Statement).values).toEqual(['c1', 'LUIS', 4]);
  expect([1, 2, 3, 4].map(retryDelayMinutes)).toEqual([1, 4, 16, 64]);
});

it('leaves notices waiting when this company cannot send account email', async () => {
  const ex = executor([notice()]);
  expect(await sendClosureNotices(null, ex as never)).toEqual({ sent: 0, skipped: 0, failed: 0 });
  expect(ex.query).not.toHaveBeenCalled();
});
