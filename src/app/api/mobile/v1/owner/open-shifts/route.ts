import { readNativeJson, withNativeOwner } from '@/lib/native-api/http.server';
import { mutateNativeOpenShift, readNativeOpenShifts } from '@/lib/native-api/open-shifts.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) => withNativeOwner(request, false, readNativeOpenShifts);
export const POST = (request: Request) => withNativeOwner(request, true, async proof =>
  mutateNativeOpenShift(proof, await readNativeJson(request, 2048)));
