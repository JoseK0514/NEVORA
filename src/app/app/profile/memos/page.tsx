import { notFound } from 'next/navigation';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { employeeMemosEnabled } from '@/lib/employee-memos/service.server';
import { EmployeeMemoWorkspace, type MemoQuery } from '@/components/employee-memos/workspace';
import { myMemosTitle, reviewMemosTitle } from '@/lib/employee-memos/model';

export async function generateMetadata({searchParams}: {searchParams: Promise<MemoQuery>}) {
  const [lang,query] = await Promise.all([readPageLang(),searchParams]);
  return {title: query.view==='todo' ? reviewMemosTitle(lang) : myMemosTitle(lang)};
}
export default async function EmployeeMemosPage({ searchParams }: { searchParams: Promise<MemoQuery> }) {
  if (!employeeMemosEnabled()) notFound();
  const proof = await requireSessionMutationProof();
  if (proof.employee.role !== 'EMPLOYEE' && proof.employee.role !== 'LEAD') notFound();
  return <EmployeeMemoWorkspace proof={proof} lang={await readPageLang()} query={await searchParams} />;
}
