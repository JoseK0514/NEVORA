import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// The hours export (Phase 2 Owner, Dec 7, 2026): the web's Reports CSV, on a disposable PostgreSQL.
export default projectConfig('native-owner-hours-export', defineConfig({test:{include:['src/test/integration/native-owner-hours-export.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:120000,passWithNoTests:false}}));
