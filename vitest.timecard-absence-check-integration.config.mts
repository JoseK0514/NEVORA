import {projectConfig,defineConfig} from './vitest.shared.mts';
// Target with scripts/phase-c-clocker-postgres.mjs: the fixture uses the same
// owned foundation database prefix as the canonical Clocker SQL shard.
export default projectConfig('timecard-absence-check-integration',defineConfig({test:{
 include:['src/test/integration/clocker-timecard-absence-check.integration.ts'],
 fileParallelism:false,testTimeout:30000,hookTimeout:120000,
}}));
