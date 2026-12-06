import { RouteSkeleton } from '@/components/route-skeleton';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { memoText } from '@/lib/employee-memos/model';

export default async function Loading() {
  return <RouteSkeleton label={memoText(await readPageLang(),'memos','memorandos')} shape="list" band={220} />;
}
