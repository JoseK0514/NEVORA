import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Company closure and Owner transfer from the app (Phase 0B, Dec 5, 2026): actual SQL on a disposable PostgreSQL.
export default projectConfig('workspace-closure', defineConfig({test:{include:['src/test/integration/workspace-closure-sql.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:60000,passWithNoTests:false}}));
