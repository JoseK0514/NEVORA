import {createEmployeeViewGet} from '@/lib/employee-view-route.server';
import {readEmployeeExchange} from '@/lib/data/employee-exchange.server';
export const dynamic='force-dynamic';
export function GET(request: Request) {
  const month = request.headers.get('x-nevora-history-month');
  return createEmployeeViewGet('exchange', proof => readEmployeeExchange(proof, undefined, null, month))(request);
}
