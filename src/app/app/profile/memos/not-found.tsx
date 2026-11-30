import { readPageLang } from '@/lib/i18n/page-lang.server';
import { MemoUnavailable } from '@/components/employee-memos/workspace';

export default async function NotFound() {
  return <MemoUnavailable lang={await readPageLang()} owner={false} />;
}
