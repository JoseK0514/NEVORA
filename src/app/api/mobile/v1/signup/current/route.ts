import { nativeSignupHandlers } from '@/lib/native-api/signup.server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: Request) { return nativeSignupHandlers().current(request); }
