import {projectConfig, defineConfig} from './vitest.shared.mts';
export default projectConfig('first-release-contracts', defineConfig({test:{
 include:['src/test/integration/first-release-contracts.integration.ts'],
 fileParallelism:false,testTimeout:600000,passWithNoTests:false,
}}));
