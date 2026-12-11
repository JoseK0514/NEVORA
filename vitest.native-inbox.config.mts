import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// The native notifications inbox (Phase 0B, Dec 5, 2026) and the Owner mark-read it shares, on a disposable PostgreSQL.
export default projectConfig('native-inbox', defineConfig({test:{include:['src/test/integration/native-inbox-sql.integration.ts','src/test/integration/phase-e-communication-notifications.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:60000,passWithNoTests:false}}));
