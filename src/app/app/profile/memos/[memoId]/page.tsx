import { notFound } from 'next/navigation';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { employeeMemoListQuery, isMemoId, memoText, myMemosTitle } from '@/lib/employee-memos/model';
import { employeeMemosEnabled, readMemo } from '@/lib/employee-memos/service.server';
import { MemoDocumentPage } from '@/components/employee-memos/document';
import type { MemoQuery } from '@/components/employee-memos/workspace';
import { MemoUnavailable } from '@/components/employee-memos/workspace';
import { EmployeePrivateDocument } from '@/components/employee-mobile/private-document';
import { employeeViewAuthority } from '@/lib/employee-view-authority.server';

// Keep the subject in the authenticated page rather than browser history.
export async function generateMetadata() {
  const lang = await readPageLang();
  return {title: memoText(lang,'Review memo','Revisar memorando') + ' · ' + myMemosTitle(lang)};
}
export default async function EmployeeMemoPage({ params, searchParams }: {
  params: Promise<{memoId:string}>; searchParams: Promise<MemoQuery>;
}) {
  if (!employeeMemosEnabled()) notFound();
  const proof = await requireSessionMutationProof();
  const { memoId } = await params;
  if (!['EMPLOYEE','LEAD'].includes(proof.employee.role) || !isMemoId(memoId)) notFound();
  const [memo,lang,query] = await Promise.all([readMemo(proof,memoId,false),readPageLang(),searchParams]);
  if (!memo) notFound();
  const authority=employeeViewAuthority(proof,'memos');
  return <EmployeePrivateDocument key={authority+memoId} endpoint={'/api/employee-memos/'+memoId}
    authority={authority} lang={lang} denied={<MemoUnavailable lang={lang} owner={false}/>}>
    <MemoDocumentPage memo={memo} lang={lang} proof={proof} owner={false} preview={false}
      employeeListQuery={employeeMemoListQuery(query.view,query.page)} />
  </EmployeePrivateDocument>;
}
