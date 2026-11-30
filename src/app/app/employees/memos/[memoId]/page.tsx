import { notFound } from 'next/navigation';
import { requireSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { isMemoId, memoHistoryOrigin, memoPreviewView } from '@/lib/employee-memos/model';
import { employeeMemosEnabled, readMemo } from '@/lib/employee-memos/service.server';
import { MemoDocumentPage } from '@/components/employee-memos/document';
import { getParam, memoHistoryHref, type MemoQuery } from '@/components/employee-memos/workspace';

// Memo subjects never become browser history entries.
export async function generateMetadata({ searchParams }: { searchParams: Promise<MemoQuery> }) {
  return { title: getParam(await searchParams, 'view')===memoPreviewView ? 'Preview memo' : 'Team memos' };
}
export default async function OwnerMemoPage({ params, searchParams }: { params: Promise<{memoId:string}>; searchParams: Promise<MemoQuery> }) {
  if (!employeeMemosEnabled()) notFound();
  const proof = await requireSessionMutationProof();
  const { memoId } = await params;
  if (proof.employee.role !== 'OWNER' || !isMemoId(memoId)) notFound();
  const [memo,lang,query] = await Promise.all([readMemo(proof,memoId,true),readPageLang(),searchParams]);
  if (!memo) notFound();
  const historyReturn = getParam(query,'from')===memoHistoryOrigin ? memoHistoryHref(memo.employeeId,query) : undefined;
  return <MemoDocumentPage memo={memo} lang={lang} proof={proof} owner historyReturn={historyReturn} preview={getParam(query,'view')===memoPreviewView} />;
}
