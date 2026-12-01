import { notFound } from 'next/navigation';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { employeeMemosEnabled } from '@/lib/employee-memos/service.server';
import { EmployeeMemoWorkspace, type MemoQuery } from '@/components/employee-memos/workspace';

export const metadata = { title: 'My memos' };
export default async function EmployeeMemosPage({ searchParams }: { searchParams: Promise<MemoQuery> }) {
  if (!employeeMemosEnabled()) notFound();
  const proof = await requireSessionMutationProof();
  if (proof.employee.role !== 'EMPLOYEE' && proof.employee.role !== 'LEAD') notFound();
  return <EmployeeMemoWorkspace proof={proof} lang={await readPageLang()} query={await searchParams} />;
}
