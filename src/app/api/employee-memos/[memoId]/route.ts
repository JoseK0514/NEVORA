import { readSessionMutationProof } from '@/lib/auth/session';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { isMemoId, memoDate, memoText } from '@/lib/employee-memos/model';
import { canReadEmployeeMemo, employeeMemosEnabled, readMemo } from '@/lib/employee-memos/service.server';
import { employeeViewAuthority } from '@/lib/employee-view-authority.server';

const privacy = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
export async function HEAD(request: Request, { params }: { params: Promise<{ memoId: string }> }) {
  const reply = (status: number) => new Response(null, { status, headers: privacy });
  if (request.headers.get('sec-fetch-site') === 'cross-site') return reply(403);
  const { memoId } = await params;
  if (!employeeMemosEnabled() || !isMemoId(memoId)) return reply(404);
  try {
    const proof = await readSessionMutationProof();
    if (!proof) return reply(401);
    if (request.headers.get('x-nevora-employee-view') !== employeeViewAuthority(proof, 'memos')) return reply(403);
    return reply(await canReadEmployeeMemo(proof, memoId) ? 204 : 404);
  } catch {
    return reply(503);
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{memoId:string}> }) {
  const absent = () => new Response(null,{ status:404,headers:privacy });
  if (!employeeMemosEnabled()) return absent();
  const { memoId } = await params;
  if (!isMemoId(memoId)) return absent();
  const proof = await readSessionMutationProof();
  if (!proof || !['OWNER','EMPLOYEE','LEAD'].includes(proof.employee.role)) return absent();
  const memo = await readMemo(proof,memoId,proof.employee.role==='OWNER');
  if (!memo?.issuedAt) return absent();
  const lang = await readPageLang();
  const t = (en: string, es: string) => memoText(lang,en,es);
  const fields = [
    [t('Recipient','Destinatario'),memo.recipient],
    [t('Location','Ubicación'),memo.location],
    [t('Sent by','Enviado por'),memo.issuer],
    [t('Sent on','Fecha de envío'),memoDate(memo.issuedAt,lang,memo.zone,true)],
    [t('Incident date','Fecha del incidente'),memoDate(memo.incidentDate,lang)],
    [t('What happened','Lo que ocurrió'),memo.facts],
    [t('Policy or expectation','Política o expectativa'),memo.expectation],
    [t('Next step','Próximo paso'),memo.nextStep],
  ].filter(([,value])=>value).map(([label,value])=>label+'\n'+value);
  return new Response([memo.subject,...fields].join('\n\n')+'\n',{ headers: {
    ...privacy,'Content-Type':'text/plain; charset=utf-8','Content-Disposition': 'attachment; filename="memo-'+memoId+'.txt"',
  } });
}
