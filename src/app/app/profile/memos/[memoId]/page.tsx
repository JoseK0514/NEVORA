import { notFound } from 'next/navigation';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { isMemoId } from '@/lib/employee-memos/model';
import { employeeMemosEnabled, readMemo } from '@/lib/employee-memos/service.server';
import { MemoDocumentPage } from '@/components/employee-memos/document';
import { MemoUnavailable } from '@/components/employee-memos/workspace';
import { EmployeePrivateDocument } from '@/components/employee-mobile/private-document';
import { employeeViewAuthority } from '@/lib/employee-view-authority.server';

// Keep the subject in the authenticated page rather than browser history.
export const metadata = { title: 'Review memo · My memos' };
export default async function EmployeeMemoPage({ params }: { params: Promise<{memoId:string}> }) {
  if (!employeeMemosEnabled()) notFound();
  const proof = await requireSessionMutationProof();
  const { memoId } = await params;
  if (!['EMPLOYEE','LEAD'].includes(proof.employee.role) || !isMemoId(memoId)) notFound();
  const [memo,lang] = await Promise.all([readMemo(proof,memoId,false),readPageLang()]);
  if (!memo) notFound();
  const authority=employeeViewAuthority(proof,'memos');
  return <EmployeePrivateDocument key={authority+memoId} endpoint={'/api/employee-memos/'+memoId}
    authority={authority} lang={lang} denied={<MemoUnavailable lang={lang} owner={false}/>}>
    <MemoDocumentPage memo={memo} lang={lang} proof={proof} owner={false} preview={false} />
  </EmployeePrivateDocument>;
}
