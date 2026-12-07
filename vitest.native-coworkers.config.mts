import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Coworkers on the iPhone app's Home (Phase 1, Dec 6, 2026), on a disposable PostgreSQL.
export default projectConfig('native-coworkers', defineConfig({test:{include:['src/test/integration/native-coworkers.integration.ts'],fileParallelism:false,testTimeout:120000,hookTimeout:120000,passWithNoTests:false}}));
