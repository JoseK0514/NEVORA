import { notFound } from 'next/navigation';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { employeeMemosEnabled } from '@/lib/employee-memos/service.server';
import { OwnerMemoWorkspace, type MemoQuery } from '@/components/employee-memos/workspace';

export const metadata = { title: 'Memos' };
export default async function OwnerMemosPage({ searchParams }: { searchParams: Promise<MemoQuery> }) {
  if (!employeeMemosEnabled()) notFound();
  const proof = await requireSessionMutationProof();
  if (proof.employee.role !== 'OWNER') notFound();
  return <OwnerMemoWorkspace proof={proof} lang={await readPageLang()} query={await searchParams} />;
}
