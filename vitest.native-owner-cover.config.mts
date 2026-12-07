import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Find cover after an approved can't-work (Phase 2 Owner, Dec 7, 2026) over the web's cover request, on a disposable PostgreSQL.
export default projectConfig('native-owner-cover', defineConfig({test:{include:['src/test/integration/native-owner-cover.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:120000,passWithNoTests:false}}));
