import {requireRoles} from '@/lib/auth/permissions';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {readPortalLanguage} from '@/lib/activation/language.server';
import {isWorkforceUuid} from '@/lib/workforce/contracts';
import {AccrualScreen} from '@/components/time-off-admin/accrual-screen';
import '../../settings-corp.css';
import './accrual.css';
export default async function AccrualPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRoles(['OWNER']);
  const proof = await requireSessionMutationProof();
  let lang: 'en' | 'es' = 'en';
  try {
    lang = (await readPortalLanguage(proof)).language;
  } catch {
    /* English */
  }
  const {operation, from} = await searchParams;
  return (
    <AccrualScreen
      key={isWorkforceUuid(operation) ? operation : 'period'}
      from={from === 'timecards' ? 'timecards' : undefined}
      lang={lang}
      operationId={isWorkforceUuid(operation) ? operation : undefined}
    />
  );
}
