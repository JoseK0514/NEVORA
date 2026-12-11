import {projectConfig} from './vitest.shared.mts';
import {defineConfig} from './vitest.shared.mts';
// Invite by QR code (Dec 7, 2026, "A, 15-minute QR"; migration 0105), on disposable PostgreSQL databases.
export default projectConfig('native-owner-qr-invitation', defineConfig({test:{include:['src/test/integration/native-owner-qr-invitation.integration.ts'],fileParallelism:false,testTimeout:120000,hookTimeout:120000,passWithNoTests:false}}));
