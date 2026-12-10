import {notFound} from 'next/navigation';
import {parsePeriod, type Period} from '@/lib/timecards/project';
import {delegatedCorrectionLinks} from '@/lib/time-corrections/delegated-navigation';
import {requireRoles,MANAGER_ROLES} from '@/lib/auth/permissions';
import {requireSessionMutationProof} from '@/lib/auth/session';
import {getWorkspace} from '@/lib/data/workspaces';
import {withOperationalCompany} from '@/lib/company-access/operational-scope.server';
import {scopedObservation} from '@/lib/company-access/observation';
import {correctionAuthority} from '@/lib/time-corrections/authority.server';
import {delegatedRecoveryScope} from '@/lib/time-corrections/delegated-authority.server';
import {ScopedReadFrame} from '@/components/company-access/scoped-read-frame';
import {OperationalUnavailable} from '@/components/company-access/operational-unavailable';
import {CorpPage,CorpNav,CorpTitle,CorpCard,CorpBody} from '@/components/corp/corp';
import {DelegatedTimeCorrectionForm} from '@/components/delegated-time-correction-form';
import { readPageLang } from '@/lib/i18n/page-lang.server';
import { ROUTE_COPY } from '../../../../route-copy';
/** RA-25 (Nov 14, 2026): the tab and screen readers name the page as its heading does ("Request time correction · NEVORA"). */
export async function generateMetadata() { return { title: ROUTE_COPY[await readPageLang()].requestCorrection }; }
export default async function DelegatedCorrectionPage({params,searchParams}:{params:Promise<{employeeId:string}>;searchParams:Promise<{start?:string|string[];end?:string|string[];from?:string|string[];shift?:string|string[]}>}){const t = ROUTE_COPY[await readPageLang()];
 const session=await requireRoles(MANAGER_ROLES),proof=await requireSessionMutationProof(),workspace=await getWorkspace(),access=await withOperationalCompany(proof,async()=>null),{employeeId}=await params;
 if(access.state==='unavailable')return <OperationalUnavailable lang={await readPageLang()} title={t.requestCorrectionUnavailable} reason={access.reason}/>;
 const {start,end,from,shift}=await searchParams;
 let period:Period|undefined;
 if(start!==undefined||end!==undefined){
   if(typeof start!=='string'||typeof end!=='string')notFound();
   try{period=parsePeriod(start,end);}catch{notFound();}
 }
 if(shift!==undefined&&(typeof shift!=='string'||!shift.trim()||shift.length>300||/[\p{Cc}\p{Cf}]/u.test(shift)||!period))notFound();
 const assignmentId=typeof shift==='string'?shift:undefined;
 const origin=period&&from==='paid-time'?'paid-time':'timecards';
 const back=period?delegatedCorrectionLinks(employeeId,period,origin,assignmentId).back:'/app/timecards';
 const authority=correctionAuthority(proof),recoveryScope=delegatedRecoveryScope(workspace.id);
 // Owner's own time changes (Dec 8, 2026): an Owner fixing their own hours saves the fix; the page says it's theirs.
 const title=session.role==='OWNER'&&employeeId===session.id?t.fixYourTime:t.requestCorrection;
 return <ScopedReadFrame observation={scopedObservation(access)}><CorpPage className="c-page--narrow" labelledBy="delegated-title"><CorpNav back={{href:back,label:origin==='paid-time'?t.timeExports:t.time}} title={title} phoneOnly/><CorpTitle id="delegated-title" title={title} wide/><CorpCard><CorpBody><DelegatedTimeCorrectionForm returnHref={back} fromTimeExports={origin==='paid-time'} viewerIsOwner={session.role==='OWNER'} key={JSON.stringify([recoveryScope,session.id,authority,employeeId,period,assignmentId])} assignmentId={assignmentId} period={period} employeeId={employeeId} actorId={session.id} authority={authority} recoveryScope={recoveryScope}/></CorpBody></CorpCard></CorpPage></ScopedReadFrame>;
}
