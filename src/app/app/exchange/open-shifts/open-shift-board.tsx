'use client';

import { noOpenShifts } from "@/components/illustrations/art/no-open-shifts";
import { useActionState, type FormEvent } from 'react';
import Link from 'next/link';
import { weekStartFor } from '@/lib/date-utils';
import { useFormStatus } from 'react-dom';
import { CorpCard, CorpRow, CorpRows } from '@/components/corp/corp';
import { BBusyLabel, BCallout, BSegs, BState } from '@/components/owner-b/b-kit';
import type { OpenShiftResult, OpenShiftView } from '@/lib/scheduling/open-shifts';
import { schedulingIssueMessage } from '@/lib/scheduling/validate-shift';
import { submitOpenShift } from './actions';
import styles from './open-shifts.module.css';
import { usePortalLang } from '@/lib/i18n/portal-lang';
import { exchangeCopy, exchangeDay, exchangeTime } from '../exchange-copy';

export function openShiftFeedback(result: OpenShiftResult, lang: 'en' | 'es', management = false) {
  const t = exchangeCopy(lang);
  switch (result.state) {
    case 'posted': return t.feedbackPosted;
    case 'claimed': return result.visibility === 'published' ? t.feedbackClaimedPublished :
      result.visibility === 'pending' ? t.feedbackClaimedPending : t.feedbackClaimedLater;
    case 'withdrawn': return t.feedbackWithdrawn;
    case 'filled': return t.feedbackFilled;
    case 'expired': return t.feedbackExpired;
    case 'ineligible':
      if (result.reason === 'SHIFT_OVERLAP') return t.claimOverlap;
      if (result.reason === 'PUBLICATION_REVIEW_REQUIRED') return management ? t.postNeedsPublishReview : t.claimNeedsPublishReview;
      return (lang === 'en' ? schedulingIssueMessage(result.reason) : undefined) ?? t.feedbackIneligible;
    case 'conflict': return t.feedbackConflict;
    case 'invalid': return t.feedbackInvalid;
    case 'forbidden': return t.feedbackForbidden;
    case 'outcome_unknown': return t.feedbackUnknown;
    case 'unavailable': return t.feedbackUnavailable;
  }
}

function PostingButton({label, working, description, className, locked}: {
  label: string; working: string; description?: string; className: string; locked: boolean;
}) {
  const {pending} = useFormStatus();
  return <button type="submit" className={className} disabled={locked && !pending}
    aria-busy={pending || undefined} aria-disabled={pending || undefined} aria-label={pending ? working : description ?? label}
    onClick={event => { if (pending) event.preventDefault(); }}>
    <BBusyLabel busy={pending} busyLabel={working} indicator="dots">{label}</BBusyLabel>
  </button>;
}

export function OpenShiftBoard({ actorId, management, intakeOpen = true, postId, shifts, locations, positions, defaults = {} }: {
  actorId: string;
  management: boolean;
  intakeOpen?: boolean;
  postId: string;
  defaults?: {date?: string; locationId?: string};
  shifts: OpenShiftView[];
  locations: {id: string; name: string}[];
  positions: {id: string; name: string}[];
}) {
  const [state, action, pending] = useActionState(submitOpenShift, {postId});
  // G98 (Phase 2): the signed-in person's language (PortalLangProvider in the app layout).
  const lang = usePortalLang(), t = exchangeCopy(lang);
  const stateLabels = {open: t.stateOpen, filled: t.stateFilled, expired: t.stateExpired, withdrawn: t.stateWithdrawn};

  // Final polish (Nov 20, 2026): an Owner's or Manager's board is the corporate kit's (the Time off policies page's parts):
  // the result as a note, the form in one card with a 560px field block and its one filled button on the block's right
  // edge, the postings as rows with a quiet Withdraw. Same form fields, same action. An Employee's list is unchanged.
  if (management) {
    const done = state.result && ['posted', 'claimed', 'withdrawn'].includes(state.result.state);
    // An empty native date or time field shows its format in grey, like a placeholder (data-empty; b-foundation.css).
    const mark = (event: FormEvent<HTMLInputElement>) => event.currentTarget.toggleAttribute('data-empty', !event.currentTarget.value);
    // Dec 8, 2026: a claim waiting for the Owner gets its own card first, with who took it and the week to publish.
    const waiting = shifts.filter(shift => shift.pendingOwnerConfirmation);
    const postings = shifts.filter(shift => !shift.pendingOwnerConfirmation);
    return <>
      {state.result ? <CorpCard ariaLabel={t.result}><div className={styles.note}>
        <BCallout tone={done ? 'green' : 'amber'} icon={done ? undefined : state.result.state === 'outcome_unknown' ? 'unknown' : 'check'} role="status"
          action={state.retry ? <form action={action}>
            <input type="hidden" name="actorId" value={actorId} />
            {Object.entries(state.retry).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
            <PostingButton className="b-btn b-btn--ghost rs-act" label={t.retryLast} working={t.retrying} locked={pending} />
          </form> : undefined}>{openShiftFeedback(state.result, lang, true)}</BCallout>
      </div></CorpCard> : null}
      {intakeOpen && locations.length > 0 && positions.length > 0 ? <details className={styles.compose}><summary className="b-btn b-btn--quiet">{t.postOpenShift}</summary><CorpCard id="post-open-shift" ariaLabel={t.postOpenShift}>
        <form action={action} autoComplete="off" className={`rs-fields ${styles.post}`} onReset={event => event.currentTarget.querySelectorAll('input[type="date"], input[type="time"]').forEach(input => input.toggleAttribute('data-empty', !(input as HTMLInputElement).defaultValue))}>
          <input type="hidden" name="kind" value="post" />
          <input type="hidden" name="id" value={state.postId} />
          <input type="hidden" name="actorId" value={actorId} />
          <div className={styles.pair}>
            <div className="rs-field"><label className="rs-field__l" htmlFor="open-shift-location">{t.location}</label>
              <select id="open-shift-location" className={`c-in rs-in ${styles.pick}`} name="locationId" required defaultValue={defaults.locationId ?? ""}>
                <option value="" disabled>{t.chooseLocation}</option>
                {locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select></div>
            <div className="rs-field"><label className="rs-field__l" htmlFor="open-shift-position">{t.position}</label>
              <select id="open-shift-position" className={`c-in rs-in ${styles.pick}`} name="positionId" required defaultValue="">
                <option value="" disabled>{t.choosePosition}</option>
                {positions.map(position => <option key={position.id} value={position.id}>{position.name}</option>)}
              </select></div>
          </div>
          <div className="rs-field"><label className="rs-field__l" htmlFor="open-shift-date">{t.date}</label>
            <input id="open-shift-date" className="c-in rs-in c-in--date" type="date" name="date" required autoComplete="off" defaultValue={defaults.date} data-empty={defaults.date ? undefined : ""} onInput={mark} /></div>
          <div className={styles.pair}>
            <div className="rs-field"><label className="rs-field__l" htmlFor="open-shift-start">{t.starts}</label>
              <input id="open-shift-start" className="c-in rs-in c-in--time" type="time" name="startTime" required autoComplete="off" data-empty="" onInput={mark} /></div>
            <div className="rs-field"><label className="rs-field__l" htmlFor="open-shift-end">{t.ends}</label>
              <input id="open-shift-end" className="c-in rs-in c-in--time" type="time" name="endTime" required autoComplete="off" data-empty="" onInput={mark} /></div>
          </div>
          <div className={styles.foot}><PostingButton className="b-btn b-btn--teal rs-act" label={t.postShift} working={t.posting} locked={pending} /></div>
        </form>
      </CorpCard></details> : <CorpCard ariaLabel={t.postOpenShift}><div className={styles.note}><BCallout tone="grey">{!intakeOpen ? t.postingClosed : locations.length ? t.addPosition : t.needsPublishing}</BCallout></div></CorpCard>}
      {waiting.length ? <CorpCard id="open-shift-waiting" label={t.waitingForYou} count={waiting.length}>
        <p className={`b-note ${styles.intro}`}>{t.waitingIntro}</p>
        <CorpRows label={t.waitingForYou}>{waiting.map(shift => {
          const title = `${exchangeDay(shift.date, lang)} · ${exchangeTime(shift.startTime, lang)} – ${exchangeTime(shift.endTime, lang)}`;
          const name = shift.claimant?.name ?? t.someone;
          return <li key={shift.id}><CorpRow title={name} detail={<BSegs parts={[title, shift.locationName, shift.positionName]} />}
            trail={<Link className="b-btn b-btn--quiet b-rowact b-rowact--quiet" href={`/app/schedule/publish?week=${encodeURIComponent(weekStartFor(shift.date))}`}
              aria-label={t.reviewAria(name, title)}>{t.reviewAndPublish}</Link>} /></li>;
        })}</CorpRows>
      </CorpCard> : null}
      {postings.length ? <CorpCard id="open-shift-postings" label={t.postings} count={postings.length}>
        <CorpRows label={t.postings}>{postings.map(shift => {
          const title = `${exchangeDay(shift.date, lang)} · ${exchangeTime(shift.startTime, lang)} – ${exchangeTime(shift.endTime, lang)}`;
          return <li key={shift.id}><CorpRow title={title} detail={<BSegs parts={[shift.locationName, shift.positionName, shift.state === 'filled' && shift.claimant ? t.takenBy(shift.claimant.name) : stateLabels[shift.state]]} />}
            trail={shift.state === 'open' ? <form action={action}>
              <input type="hidden" name="kind" value="withdraw" />
              <input type="hidden" name="id" value={shift.id} />
              <input type="hidden" name="actorId" value={actorId} />
              <PostingButton className="b-btn b-btn--quiet b-rowact b-rowact--quiet" label={t.withdraw} working={t.withdrawing} locked={pending} description={t.withdrawAria(shift.positionName, title) + " · " + shift.locationName} />
            </form> : undefined} /></li>;
        })}</CorpRows>
      </CorpCard> : waiting.length ? null : <CorpCard ariaLabel={t.postings}><div className={styles.note}><BCallout tone="grey" icon="empty">{t.noPostings}</BCallout></div></CorpCard>}
    </>;
  }

  // Batch nav gate (Nov 23, 2026): an Employee's or Lead's list in the same kit parts as the managers' (the result as a note
  // in a card, the postings as rows with a quiet Claim), instead of the older quiet list. Same form fields, same action.
  const reserved = shifts.filter(shift => shift.pendingOwnerConfirmation);
  const claimable = shifts.filter(shift => shift.state === 'open');
  return <>
    {state.result ? <CorpCard ariaLabel={t.result}><div className={styles.note}>
      <BCallout tone={state.result.state === 'claimed' ? 'green' : 'amber'} icon={state.result.state === 'claimed' ? undefined : state.result.state === 'outcome_unknown' ? 'unknown' : 'check'} role="status"
        action={state.retry ? <form action={action}>
          <input type="hidden" name="actorId" value={actorId} />
          {Object.entries(state.retry).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <PostingButton className="b-btn b-btn--ghost rs-act" label={t.retryLast} working={t.retrying} locked={pending} />
        </form> : undefined}>{openShiftFeedback(state.result, lang)}</BCallout>
    </div></CorpCard> : null}

    {reserved.length ? <CorpCard label={t.reservedShifts} count={reserved.length}>
      <CorpRows label={t.reservedShifts}>{reserved.map(shift => <li key={shift.id}>
        <CorpRow title={`${exchangeDay(shift.date, lang)} · ${exchangeTime(shift.startTime, lang)} – ${exchangeTime(shift.endTime, lang)}`}
          detail={<BSegs parts={[shift.locationName, shift.positionName, t.claimPendingOwner]} />} />
      </li>)}</CorpRows>
    </CorpCard> : null}
    {claimable.length ? <CorpCard id="open-shift-claimable" label={t.canClaim} count={claimable.length}>
      <CorpRows label={t.canClaim}>{claimable.map(shift => {
        const title = `${exchangeDay(shift.date, lang)} · ${exchangeTime(shift.startTime, lang)} – ${exchangeTime(shift.endTime, lang)}`;
        return <li key={shift.id}><CorpRow title={title} detail={<BSegs parts={[shift.locationName, shift.positionName]} />}
          trail={shift.state === 'open' ? <form action={action}>
            <input type="hidden" name="kind" value="claim" />
            <input type="hidden" name="id" value={shift.id} />
            <input type="hidden" name="actorId" value={actorId} />
            <PostingButton className="b-btn b-btn--quiet b-rowact b-rowact--quiet" label={t.claim} working={t.claiming} locked={pending} description={t.claimAria(shift.positionName, title) + " · " + shift.locationName} />
          </form> : undefined} /></li>;
      })}</CorpRows>
    </CorpCard> : <CorpCard as="div">
      {/* The drawing only when the whole screen is empty: never under the reserved list or a result (review, Dec 9). */}
      <BState kind="empty" art={reserved.length || state.result ? undefined : noOpenShifts} title={t.noneToClaim} />
    </CorpCard>}
  </>;
}
