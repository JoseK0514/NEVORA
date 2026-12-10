import { nativeFailure, withNativeEmployee } from '@/lib/native-api/http.server';
import { nativeStaffTask } from '@/lib/staff-tasks/native-http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ resource: string[] }> };

function dispatch(request: Request, { params }: Context) {
  return withNativeEmployee(request, request.method === 'POST', async proof => {
    const { resource } = await params;
    if (resource.length > 2) return nativeFailure('not_found', 404);
    return nativeStaffTask(request, resource[0], resource[1], proof);
  });
}
export const GET = dispatch;
export const POST = dispatch;
