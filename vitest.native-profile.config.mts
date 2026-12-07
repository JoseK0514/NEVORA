import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// The iPhone app's own contact details and password (Phase 1, Dec 6, 2026) over the web's services, on a disposable PostgreSQL.
export default projectConfig('native-profile', defineConfig({test:{include:['src/test/integration/native-profile.integration.ts'],fileParallelism:false,testTimeout:120000,hookTimeout:120000,passWithNoTests:false}}));
