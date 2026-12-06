import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
export default projectConfig('missed-clock-in-integration', defineConfig({test:{include:['src/test/integration/missed-clock-in-alert.integration.ts'],fileParallelism:false,testTimeout:60000,hookTimeout:60000}}));
