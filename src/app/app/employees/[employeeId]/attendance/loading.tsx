import {RouteSkeleton} from '@/components/route-skeleton';
import {readPageLang} from '@/lib/i18n/page-lang.server';
import {attendanceHistoryCopy} from './copy';

export default async function Loading() {
  const lang = await readPageLang();
  return <RouteSkeleton route="wa-member" label={attendanceHistoryCopy[lang].loading} shape="cards" band={216} overlap={false} />;
}
