import { nativeSignupHandlers } from '@/lib/native-api/signup.server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(request: Request) { return nativeSignupHandlers().createWorkspace(request); }
