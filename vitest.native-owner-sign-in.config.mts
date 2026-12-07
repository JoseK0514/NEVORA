import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Help someone sign in (Phase 2 Owner, Dec 7, 2026) over the web's assisted recovery and Clocker PIN writer, on a disposable PostgreSQL.
export default projectConfig('native-owner-sign-in', defineConfig({test:{include:['src/test/integration/native-owner-sign-in.integration.ts'],fileParallelism:false,testTimeout:600000,hookTimeout:120000,passWithNoTests:false}}));
