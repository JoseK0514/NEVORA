import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
export default projectConfig('schedule-shift-times-browser', defineConfig({test:{include:['src/test/integration/schedule-shift-times-browser.integration.ts','src/test/integration/schedule-week-board-browser.integration.ts','src/test/integration/schedule-week-plan-browser.integration.ts'],fileParallelism:false,testTimeout:900000,passWithNoTests:false}}));
