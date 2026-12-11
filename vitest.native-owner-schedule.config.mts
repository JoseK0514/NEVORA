import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// The native Owner Schedule (Phase 1, Dec 6, 2026) over the web's schedule writers, on a disposable PostgreSQL.
export default projectConfig('native-owner-schedule', defineConfig({test:{include:['src/test/integration/native-owner-schedule.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:120000,passWithNoTests:false}}));
