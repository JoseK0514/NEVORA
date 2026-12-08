import { createCalendarFeedHandler } from '@/lib/calendar/http.server';
import { readCalendarFeed } from '@/lib/calendar/service.server';
import { privateWorkspaceToken } from '@/lib/workspace-routing/token-envelope.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const feed = createCalendarFeedHandler(async password => {
  const token = await privateWorkspaceToken('CALENDAR', password);
  return token ? readCalendarFeed(token, undefined, true) : {state:'unauthorized',reason:'invalid_link'};
}, true);
export const GET = (request: Request) => feed(request, {params:Promise.resolve({token:''})});
export const HEAD = GET;
