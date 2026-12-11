import { calendarAuthority, manageEmployeeCalendarCredentials } from '@/lib/calendar/service.server';
import { calendarCommandBody, calendarResultReply } from '@/lib/native-api/calendar';
import { NATIVE_API_VERSION, nativeFailure, nativeJson, readNativeJson, withNativeEmployee } from '@/lib/native-api/http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = (request: Request) => withNativeEmployee(request, true, async proof => {
  const command = calendarCommandBody(await readNativeJson(request,4096),calendarAuthority(proof));
  if (!command || command.kind === 'REVOKE') return nativeFailure('invalid',400);
  const result = await manageEmployeeCalendarCredentials(proof,command);
  if (result.status === 'credentials_created') {
    return nativeJson({apiVersion:NATIVE_API_VERSION,state:'credentials_created',
      path:result.path,username:result.username,password:result.password,generation:result.generation});
  }
  const reply = calendarResultReply(result);
  return nativeJson({ apiVersion:NATIVE_API_VERSION,...reply.body },reply.status);
});
