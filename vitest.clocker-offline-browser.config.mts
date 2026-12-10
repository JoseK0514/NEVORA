import { defineConfig, projectConfig } from './vitest.shared.mts';
export default projectConfig('clocker-offline-browser', defineConfig({
  test: { include: ['src/test/integration/offline-clocker-browser.integration.ts'], fileParallelism: false, testTimeout: 600000, passWithNoTests: false },
}));
