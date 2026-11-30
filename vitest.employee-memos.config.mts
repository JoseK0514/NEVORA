import { defineConfig, projectConfig } from './vitest.shared.mts';

export default projectConfig('employee-memos', defineConfig({
  test: {
    include: ['src/test/integration/employee-memos.integration.ts'],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
}));
