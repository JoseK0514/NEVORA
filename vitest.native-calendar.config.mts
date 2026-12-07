import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// The iPhone app's private calendar link (Phase 2, Dec 7, 2026) over the web's calendar service, on a disposable PostgreSQL.
export default projectConfig('native-calendar', defineConfig({test:{include:['src/test/integration/native-calendar.integration.ts'],fileParallelism:false,testTimeout:120000,hookTimeout:120000,passWithNoTests:false}}));
