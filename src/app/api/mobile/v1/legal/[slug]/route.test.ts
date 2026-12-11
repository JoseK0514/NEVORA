import {beforeEach, expect, it, rs} from '@rstest/core';

import * as policies from '@/lib/legal/policies' with {rstest: 'importActual'};

const m = rs.hoisted(() => ({visible: true}));
rs.mock('@/lib/legal/policies', () => ({...policies, policiesVisible: () => m.visible}));
import {GET} from './route';

const get = (slug: string, headers: Record<string, string> = {}) =>
  GET(new Request(`https://nevora.example/api/mobile/v1/legal/${slug}`, {headers}), {params: Promise.resolve({slug})});
const reply = async (response: Response) => [response.status, (await response.json()) as Record<string, unknown>] as const;
beforeEach(() => { m.visible = true; });

it('serves a policy without a session, uncached', async () => {
  const response = await get('privacy');
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  const [status, body] = await reply(response);
  expect(status).toBe(200);
  expect(body).toMatchObject({state: 'ready', document: {slug: 'privacy', title: 'Privacy Policy'}});
});

it('answers not_found for an unknown page and wherever the web hides the policies', async () => {
  expect((await reply(await get('cookies')))).toEqual([404, {apiVersion: 1, state: 'not_found'}]);
  m.visible = false;
  expect((await reply(await get('terms')))).toEqual([404, {apiVersion: 1, state: 'not_found'}]);
});

it('keeps the native boundary: no browser cookies', async () => {
  expect((await get('privacy', {cookie: 'a=b'})).status).toBe(403);
});
