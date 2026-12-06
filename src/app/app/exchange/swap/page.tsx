import { routeTitle } from "@/app/app/route-titles";
import { firstReleaseEnabled } from "@/lib/first-release";
import {ResponsiveEmployeeCreation} from '@/components/employee-mobile/creation';
import {employeeViewAuthority} from '@/lib/employee-view-authority.server';
import {randomUUID} from 'node:crypto';
import { moduleGate } from "@/lib/workspace-presentation/current.server";
import {readShiftChangeAvailability} from '@/lib/data/shift-changes';
import {matchesDisplayedShift} from '../../../../lib/shift-changes/displayed-terms';
import { getWorkspace } from "@/lib/data/workspaces";
import { businessDate } from "@/lib/business-time";
import { redirect } from "next/navigation";
import { SwapPageContent } from '@/components/swap-page-content';
import {exchangeShiftDisplay} from '@/lib/shift-changes/shift-display';
import {requireSessionMutationProof} from "@/lib/auth/session";
import {readShiftChangeTerms} from "@/lib/data/shift-change-snapshot";
import {readPortalLanguage} from "@/lib/activation/language.server";
import {exchangeCopy} from "../exchange-copy";

import { requireSelfService } from "@/lib/auth/permissions";
import {
  getPublishedShift,
  listSwapTargets,
} from "@/lib/data/exchanges";

/** Review B1 (NV-022): the page title in the tab and for screen readers. */
export const generateMetadata = () => routeTitle(firstReleaseEnabled() ? "swapOnly" : "swap")();


export default async function SwapPage({
  searchParams,
}: {
  searchParams: Promise<{ sourceShiftId?: string; mode?: string }>;
}) {
  const moduleOff = await moduleGate("marketplace");
  if (moduleOff) return moduleOff;

  const session = await requireSelfService("/app/exchange?tab=requests");
  const params = await searchParams;
  const allowCoverOffers = !firstReleaseEnabled();
  const cover = params.mode === 'cover';

  // Opened without choosing a shift (a bare link): Schedule asks for the shift to swap (review B6, NV-282, NV-290: never a
  // silent list). Only a chosen shift that is missing, someone else's or past is an error.
  if (!params.sourceShiftId) {
    redirect(cover && !allowCoverOffers ? "/app/schedule" : "/app/schedule?intent=swap");
  }

  const source = await getPublishedShift(params.sourceShiftId);
  if (cover && !allowCoverOffers) {
    if (!source || source.employeeId !== session.id) redirect('/app/schedule');
    const schedule = new URLSearchParams({ week: source.weekStart, day: source.date, shift: source.id });
    redirect(`/app/schedule?${schedule}`);
  }

  const workspace = await getWorkspace();
  if (
    !source ||
    source.employeeId !== session.id ||
    source.date < businessDate(new Date(), workspace.timeZone)
  ) {
    redirect("/app/exchange?error=INVALID_SHIFT");
  }

  // Offer it for cover (v5 shift sheet): only the coverage check is needed, no swap candidates.
  const targets = cover ? [] : await listSwapTargets(source, session.id);
  const proof=await requireSessionMutationProof();
  const reviewed=await readShiftChangeTerms(proof,source.id);if(!reviewed||!matchesDisplayedShift(source,reviewed.source))redirect('/app/exchange?error=EXCHANGE_CHANGED');
  const reviewedSource=exchangeShiftDisplay(source);
  // Each candidate resolves to its reviewed fields, null (refused by the rules) or 'changed' (its terms moved mid-read).
  const reads=await Promise.all(targets.map(async shift=>{const terms=await readShiftChangeTerms(proof,source.id,shift.id);if(!terms?.target||!terms.targetTermsFingerprint||terms.sourceTermsFingerprint!==reviewed.sourceTermsFingerprint||!matchesDisplayedShift(source,terms.source)||!matchesDisplayedShift(shift,terms.target))return 'changed' as const;const allowed=await readShiftChangeAvailability(proof,{kind:'PROPOSE_SWAP',operationId:randomUUID(),sourceShiftId:terms.source.shiftId,sourceEpisodeId:terms.source.assignmentEpisodeId,sourceTermsFingerprint:terms.sourceTermsFingerprint,targetShiftId:terms.target.shiftId,targetEpisodeId:terms.target.assignmentEpisodeId,targetTermsFingerprint:terms.targetTermsFingerprint});if(!allowed.allowed)return null;return {shift,fields:{targetShiftId:terms.target.shiftId,targetEpisodeId:terms.target.assignmentEpisodeId,targetTermsFingerprint:terms.targetTermsFingerprint}};}));
  const changedMidRead=reads.includes('changed');
  const reviewedTargets=reads.filter(t=>t!==null&&t!=='changed').map(({shift,fields})=>({shift:exchangeShiftDisplay(shift),fields}));

  const sourceFields={sourceShiftId:reviewed.source.shiftId,sourceEpisodeId:reviewed.source.assignmentEpisodeId,sourceTermsFingerprint:reviewed.sourceTermsFingerprint};
  // With no shift to swap into, the fallback is the real coverage offer, checked the same way as on Shift requests.
  // Candidates that changed mid-read withhold every form; candidates the rules refuse still allow the coverage check.
  // G98 (Phase 2): this page's one sentence of its own follows the person's language (read only when it is shown).
  const coverage=!allowCoverOffers||reviewedTargets.length||changedMidRead?null:await readShiftChangeAvailability(proof,{kind:'OFFER_COVERAGE',operationId:randomUUID(),...sourceFields}).catch(async()=>{let lang:'en'|'es'='en';try{lang=(await readPortalLanguage(proof)).language;}catch{/* English */}return {allowed:false,notice:exchangeCopy(lang).policyUnavailable};});
  return <ResponsiveEmployeeCreation authority={employeeViewAuthority(proof,'creation')} mode={cover?'cover':'swap'} sourceId={source.id}><SwapPageContent source={reviewedSource} sourceFields={sourceFields} targets={reviewedTargets} coverage={coverage} mode={cover ? 'cover' : 'swap'} /></ResponsiveEmployeeCreation>;
}
