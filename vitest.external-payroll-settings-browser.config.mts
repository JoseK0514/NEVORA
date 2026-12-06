import {projectConfig,defineConfig} from './vitest.shared.mts';
export default projectConfig('external-payroll-settings-browser',defineConfig({test:{include:['src/test/integration/external-payroll-settings-browser.integration.ts'],fileParallelism:false,maxWorkers:1,testTimeout:360000,hookTimeout:30000}}));
