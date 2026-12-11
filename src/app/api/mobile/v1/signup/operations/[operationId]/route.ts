import { nativeSignupHandlers } from '@/lib/native-api/signup.server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: Promise<{ operationId: string }> }) { return nativeSignupHandlers().operation(request, (await params).operationId); }
