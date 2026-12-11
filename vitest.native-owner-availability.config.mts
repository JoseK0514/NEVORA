import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Team availability, the weekly deadline and time-off balances (Phase 2 Owner, Dec 7, 2026) over the web's own reads and commands, on a disposable PostgreSQL.
export default projectConfig('native-owner-availability', defineConfig({test:{include:['src/test/integration/native-owner-availability.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:120000,passWithNoTests:false}}));
