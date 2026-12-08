import { defineConfig, projectConfig } from './vitest.shared.mts';
export default projectConfig('clocker-offline-browser', defineConfig({
  test: { include: ['src/test/integration/clocker-offline-browser.integration.ts'], fileParallelism: false, testTimeout: 600000, passWithNoTests: false },
}));
