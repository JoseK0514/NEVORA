import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// The Owner sign-in email change and phone (Dec 6, 2026, option A; migration 0104), on a disposable PostgreSQL.
export default projectConfig('native-owner-account', defineConfig({test:{include:['src/test/integration/native-owner-account.integration.ts'],fileParallelism:false,testTimeout:120000,hookTimeout:120000,passWithNoTests:false}}));
