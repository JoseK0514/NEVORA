import { afterEach, expect, it, rs } from '@rstest/core';

const mock = rs.hoisted(() => ({
  boundOrigin: '',
  noticeOrigin: rs.fn(),
}));

rs.mock('@/lib/workspace-routing/worker.server', () => ({
  async withWorkerWorkspace(origin: string, work: () => Promise<unknown>) {
    mock.boundOrigin = origin;
    try { return await work(); } finally { mock.boundOrigin = ''; }
  },
}));
rs.mock('@/lib/workspace-routing/runtime-config.server', () => ({
  workspaceRequestOrigin: (request: Request) => new URL(request.url).origin,
  workspaceRuntimeEnvironment: async () => ({ FUEL_PORTAL_ORIGIN: mock.boundOrigin }),
}));
rs.mock('@/lib/workspace-closure/service.server', () => ({
  finalizeDueClosures: async () => 1,
}));
rs.mock('@/lib/workspace-closure/notices.server', () => ({
  closureNoticeSender: (env: NodeJS.ProcessEnv) => mock.noticeOrigin(env.FUEL_PORTAL_ORIGIN),
  sendClosureNotices: async () => ({ sent: 1 }),
}));

import { GET } from './route';

afterEach(() => {
  mock.noticeOrigin.mockClear();
  rs.unstubAllEnvs();
});

it('uses the bound company origin for closure notices', async () => {
  const secret = 'fictional-worker-secret'.repeat(2);
  const origin = 'https://company-a.portal.example.invalid';
  rs.stubEnv('NOTIFICATION_WORKER_SECRET', secret);
  rs.stubEnv('NEVORA_WORKSPACE_MODE', 'isolated');
  rs.stubEnv('FUEL_PORTAL_ORIGIN', 'https://signup.example.invalid');

  const response = await GET(new Request(origin + '/api/internal/workspace-closure/run', {
    headers: { Authorization: 'Bearer ' + secret },
  }));

  expect(response.status).toBe(200);
  expect(mock.noticeOrigin.mock.calls).toEqual([[origin]]);
});
