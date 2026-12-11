import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Decided history (Phase 2 Owner, Dec 7, 2026) over the web's decided time off and shift-change Activity, on a disposable PostgreSQL.
export default projectConfig('native-owner-history', defineConfig({test:{include:['src/test/integration/native-owner-history.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:120000,passWithNoTests:false}}));
