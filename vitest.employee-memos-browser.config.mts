import { defineConfig, projectConfig } from './vitest.shared.mts';

export default projectConfig('employee-memos-browser', defineConfig({
  test: {
    include: ['src/test/integration/employee-memos-browser.integration.ts'],
    fileParallelism: false,
    testTimeout: 180000,
    hookTimeout: 30000,
  },
}));
