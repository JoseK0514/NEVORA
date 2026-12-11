import { readNativeJson, withNativeEmployee } from '@/lib/native-api/http.server';
import { mutateNativeOpenShift, readNativeOpenShifts } from '@/lib/native-api/open-shifts.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) => withNativeEmployee(request, false, readNativeOpenShifts);
export const POST = (request: Request) => withNativeEmployee(request, true, async proof =>
  mutateNativeOpenShift(proof, await readNativeJson(request, 2048)));
