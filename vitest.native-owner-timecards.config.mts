import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Owner Timecards (Phase 2 Owner, Dec 7, 2026) over the web's timecard read and approval command, on a disposable PostgreSQL.
export default projectConfig('native-owner-timecards', defineConfig({test:{include:['src/test/integration/native-owner-timecards.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:120000,passWithNoTests:false}}));
