'use client';

import {firstReleasePathAvailable} from '@/lib/first-release';
import { englishOnlyRelease } from '@/lib/i18n/release-language';
import Link from 'next/link';
import {useRef, useState, useSyncExternalStore, type ReactNode, type RefObject} from 'react';
import {KeyIcon} from '@phosphor-icons/react/dist/ssr/Key';
import {TrashIcon} from '@phosphor-icons/react/dist/ssr/Trash';
import {CaretRightIcon} from '@phosphor-icons/react/dist/ssr/CaretRight';
import {CaretDownIcon} from '@phosphor-icons/react/dist/ssr/CaretDown';
import {BellIcon} from '@phosphor-icons/react/dist/ssr/Bell';
import {CalendarPlusIcon} from '@phosphor-icons/react/dist/ssr/CalendarPlus';
import {SignOutIcon} from '@phosphor-icons/react/dist/ssr/SignOut';
import {ClockIcon} from '@phosphor-icons/react/dist/ssr/Clock';
import {BriefcaseIcon} from '@phosphor-icons/react/dist/ssr/Briefcase';
import {LockKeyIcon} from '@phosphor-icons/react/dist/ssr/LockKey';
import {EnvelopeSimpleIcon} from '@phosphor-icons/react/dist/ssr/EnvelopeSimple';
import {BButton, BButtonLink, BCallout, BCard, BChip, BHero, BIcon, BScreen, BStack} from '../owner-b/b-kit';
import {BCardNote} from './parts';
import {ACCOUNT_LOCALE, accountCopy} from './account-copy';
import {usePortalLang} from '@/lib/i18n/portal-lang';
import type {PrivatePanelState} from '../../lib/private-snapshot-client';
import type {EmployeeViewSnapshot} from '../../lib/employee-view';
import {timeZoneLabel} from '../../lib/time-zone-label';
import type {AuthLang} from '../../lib/auth-copy';
import {useProfileLanguageChange} from '../employee-mobile/use-profile-language-change';
import {profileCopy} from '../employee-mobile/profile-copy';
import {EMPLOYEE_CONTACT_PATH} from '../../lib/employee-contact';
import {PASSWORD_CHANGE_PATH} from '../../lib/auth/password-change';
import {passwordChangeCopy} from '../../app/app/profile/password/copy';
import type {CalendarCommand} from '../../lib/calendar/types';
import type {CalendarClientState} from '../../lib/calendar/client';
import type {DeviceSnapshot} from '../../lib/notifications/device-client';
import {useAccountBack} from '../employee-mobile/account-back';
import {deviceAlertsCopy} from '../employee-mobile/device-alerts-copy';
import {deviceFeedback} from '../employee-mobile/device-feedback-copy';
import type {DeletionFormState} from '@/app/app/account/delete/actions';
import {logout} from '@/app/login/actions';
import {PortalSignout} from '../portal-signout';
import './account.css';
import { BRetryButton } from "../owner-b/b-retry-button";
import {CalendarLinkField, CalendarManageCard} from './calendar-parts';

/* Employee phones, Direction B, the Account group (mock e-profile, e-calendar, e-alerts, e-delete). Each screen draws the
 * read, state and commands its page already owns; the corporate layout beside it is what tablets and desktop show. */

const Chev = () => <CaretRightIcon className="b-chev" size={18} weight="bold" aria-hidden="true" />;

/** A read-only field: a small grey label over its value, and an optional grey line saying what the value is for. With
 * `href` the row opens the place to change it (contact details), and names itself in the address first so Back returns
 * to it (Employee Profile fixes, Dec 1, 2026). */
function Field({label, value, help, href, id}: {label: string; value: string; help?: string; href?: string; id?: string}) {
  // Phase 8 (review C, row 13): the hint belongs to the value; from 768px it sits under the value, not in the label column.
  const body = <span className="b-row__tx"><span className="b-row__s">{label}</span><span className="b-row__t">{value}</span>{help ? <span className="b-row__s eb-field__help">{help}</span> : null}</span>;
  return <li className="b-li">{href
    ? <Link id={id} className="b-row b-row--link eb-field" href={href} onClick={markProfileReturn}>{body}<Chev /></Link>
    : <div className="b-row eb-field">{body}</div>}</li>;
}

/** Employee Profile fixes (Dec 1, 2026): a Profile row that opens another page names itself in Profile's address before
 * leaving, so the browser's Back (as well as the page's own back link) returns focus to it. */
export function markProfileReturn(event: {currentTarget: HTMLElement}) {
  const id = event.currentTarget.id.replace(/^b-/, '');
  try { if (id) window.history.replaceState(window.history.state, '', `#${id}`); } catch { /* Back still returns to Profile. */ }
}

/** The device's own time zone, or null before hydration (so the row shows until it can be compared). */
const subscribeNone = () => () => {};
const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } };
const serverZone = () => null;

/** Profile and settings (board E-Profile): Personal info as label-over-value rows, Language, Calendar and alerts,
 * Security, then Account. The read is the page's own (one controller for both presentations). */
import { employeeMemos,memoText } from "@/lib/employee-memos/model";

export function EmployeeProfileB({state, onRetry, lang, passkeys, policies, ending, name, employeeId, memos, alertStatus}: {
  state: PrivatePanelState<EmployeeViewSnapshot>; onRetry: () => void; lang: AuthLang; passkeys: boolean; policies: boolean; ending: boolean;
  /** Kept for callers; since Phase 4 (EM-030) the Calendar and alerts card shows for an Employee and a Lead alike. */
  lead?: boolean;
  /** The signed-in name the shell already shows, for Name while the profile read is unavailable (review B6, NV-285). */
  name?: string;
  /** The Employee ID this person signs in with, from the page's session (inspection Nov 14, BR-13). Hidden while paused, like Name. */
  employeeId?: string;
  memos?: boolean;
  alertStatus: string;
}) {
  const ready = !state.paused && state.snapshot?.state === 'ready' && state.snapshot.kind === 'profile' ? state.snapshot : null;
  const denied = state.snapshot?.state === 'unavailable' && state.snapshot.reason === 'access_denied';
  const phase = state.paused ? 'paused' : ready ? 'ready' : denied ? 'denied' : state.refreshing ? 'loading' : 'unavailable';
  const portalLang = usePortalLang(), copy = accountCopy(portalLang), t = copy.profile, c = copy.common;
  // A value that can't be shown is said in words ("–" reads as nothing, or "en dash", to a screen reader).
  const value = (text: string | undefined) => text ?? t.unavailable;
  const languageCopy = profileCopy[portalLang], {pick, busy, failed} = useProfileLanguageChange();
  const zone = useSyncExternalStore(subscribeNone, deviceZone, serverZone);
  // Time zone earns its row only when it isn't the zone this phone is already in.
  const showZone = !ready || zone === null || zone !== ready.profile.timeZone;
  const contactHref = (field: 'phone' | 'email') => `${EMPLOYEE_CONTACT_PATH}?field=${field}`;
  const rowLink = (id: string, href: string, icon: ReactNode, title: string, sub?: string, tone: 'grey' | 'red' = 'grey') =>
    <li className="b-li"><Link id={id} className="b-row b-row--link" href={href} onClick={markProfileReturn}><BIcon tone={tone}>{icon}</BIcon>
      <span className="b-row__tx"><span className="b-row__t"><span className="b-row__tt">{title}</span></span>{sub ? <span className="b-row__s">{sub}</span> : null}</span><Chev /></Link></li>;
  return <BScreen back>
    <BHero back={{href: '/app/more', label: c.more}} title={t.title} titleId="b-profile-title" />
    <BStack>
      {ending ? <BCard><p className="b-state eb-pad" role="status">{c.signingOut}</p></BCard> : <>
        <BCard title={t.personal} id="b-profile-personal">
          <ul className="b-list" aria-label={t.listLabel}>
            <Field label={t.name} value={value(ready?.profile.name ?? (state.paused ? undefined : name))} />
            <Field label={t.employeeId} value={value(state.paused ? undefined : employeeId)} help={t.idHelp} />
            {/* Both contact rows always show (an empty one says so), and each opens the edit page at its own field. */}
            {ready ? <Field id="b-profile-phone" label={t.contactPhone} value={ready.profile.phone || t.notAdded} href={contactHref('phone')} /> : null}
            {ready ? <Field id="b-profile-email" label={t.contactEmail} value={ready.profile.email || t.notAdded} href={contactHref('email')} /> : null}
            <Field label={t.locations} value={ready ? ready.profile.locations.join(' · ') || t.noLocations : value(undefined)} />
            {showZone ? <Field label={t.timeZone} value={value(ready ? timeZoneLabel(ready.profile.timeZone).replace(/ time$/, '') : undefined)} /> : null}
          </ul>
          {/* Employment details still come from the team record. */}
          {ready ? <BCardNote>{copy.personalNote}</BCardNote> : null}
          {ready ? null : <div className="eb-status">
            <p className="b-state" role="status">{state.paused ? t.paused : denied ? t.denied : state.refreshing ? t.checking : t.failed}</p>
            {denied ? <BButtonLink href="/login" kind="teal" full>{c.signIn}</BButtonLink> : phase === 'unavailable' ? <BRetryButton kind="quiet" full onClick={onRetry}>{c.tryAgain}</BRetryButton> : null}
          </div>}
        </BCard>
        {!englishOnlyRelease() && <BCard id="b-profile-display">
          <ul className="b-list"><li className="b-li"><div className="b-row eb-pref">
            {/* The title is in both languages, so someone stuck in the wrong one can still find it. The hint speaks only
              * while a change is saving or after it failed; its status region is always there, so both are announced. */}
            <span className="b-row__tx"><span className="b-row__t" id="b-profile-language">{t.languageBoth}</span><span className={failed ? 'b-row__s eb-lang-failed' : 'b-row__s'} id="b-profile-language-hint" role="status">{busy ? languageCopy.languageSaving : failed ? languageCopy.languageFailed : ''}</span></span>
            <div className="eb-lseg" role="group" aria-labelledby="b-profile-language" aria-describedby="b-profile-language-hint" aria-busy={busy || undefined}>
              {([['en', 'English'], ['es', 'Español']] as const).map(([code, name]) => <button key={code} type="button" lang={code} aria-pressed={lang === code} aria-disabled={busy || undefined} onClick={() => { if (!busy) void pick(code, lang); }}>{name}</button>)}
            </div>
          </div></li></ul>
        </BCard>}
        {/* Phase 4 (EM-030): the same card for an Employee and a Lead; both use both features. */}
        <div className="eb-calalerts"><BCard title={firstReleasePathAvailable("/app/profile/device-alerts") ? t.calendarAlerts : t.calendar} id="b-profile-calendar"><ul className="b-list">
          {rowLink('b-profile-calendar-link', '/app/profile/calendar?from=profile', <CalendarPlusIcon weight="bold" />, t.addCalendar, t.calendarSub)}
          {firstReleasePathAvailable('/app/profile/device-alerts') ? rowLink('b-profile-alerts-link', '/app/profile/device-alerts?from=profile', <BellIcon weight="bold" />, t.alerts, alertStatus) : null}
        </ul></BCard></div>
        {memos && !state.paused && !denied ? <BCard id="b-profile-memos"><ul className="b-list">
          {rowLink('b-profile-memos-link', employeeMemos, <EnvelopeSimpleIcon weight="bold" />, memoText(lang, "My memos", "Mis memorandos"), t.memosSub)}
        </ul></BCard> : null}
        <BCard title={t.security} id="b-profile-security">
          <ul className="b-list">
            {rowLink('b-profile-password', PASSWORD_CHANGE_PATH, <LockKeyIcon weight="bold" />, passwordChangeCopy[portalLang].title)}
            {passkeys ? rowLink('b-profile-passkeys', '/app/profile/passkeys', <KeyIcon weight="bold" />, t.passkeys, t.passkeysSub) : null}
          </ul>
        </BCard>
        {/* Deleting the account stays separate from routine security actions. */}
        {policies ? <BCard title={t.account} id="b-profile-account"><ul className="b-list">
          {rowLink('b-profile-account-deletion', '/app/account/delete', <TrashIcon weight="bold" />, copy.deleteTitle, copy.deleteSub, 'red')}
        </ul></BCard> : null}
        <PortalSignout className="eb-signout"><button type="submit" className="eb-signout__btn"><SignOutIcon size={18} weight="bold" aria-hidden="true" />{copy.signOut}</button></PortalSignout>
      </>}
    </BStack>
  </BScreen>;
}

/** The calendar apps (English, for callers that list them); the screen reads each app's words in the person's language. */
const providerEn = accountCopy('en').calendar.provider;
export const CALENDAR_PROVIDERS = [
  {id: 'apple', name: 'Apple Calendar', detail: providerEn.apple.detail, steps: providerEn.apple.steps, guide: [providerEn.apple.guide, 'https://support.apple.com/en-us/102301']},
  {id: 'google', name: 'Google Calendar', detail: providerEn.google.detail, steps: providerEn.google.steps, guide: [providerEn.google.guide, 'https://support.google.com/calendar/answer/37100?hl=en']},
  {id: 'outlook', name: 'Outlook', detail: providerEn.outlook.detail, steps: providerEn.outlook.steps, guide: [providerEn.outlook.guide, 'https://support.microsoft.com/en-us/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web']},
] as const;

type CalendarBProps = Omit<CalendarClientState, 'pendingKind'> & {pendingKind?: CalendarCommand['kind'] | null; onCommand: (kind: CalendarCommand['kind']) => void; onCopy: () => void; onRetry: () => void;
  confirmation: {kind: 'ROTATE' | 'REVOKE'; generation: string | null} | null; open: string | null; onOpen: (id: string | null) => void;
  onAsk: (kind: 'ROTATE' | 'REVOKE', button: HTMLButtonElement) => void; onCancel: () => void; onConfirm: () => void;
  feedbackRef?: RefObject<HTMLParagraphElement | null>; confirmRef?: RefObject<HTMLDivElement | null>; resetRef?: RefObject<HTMLButtonElement | null>; revokeRef?: RefObject<HTMLButtonElement | null>};

/** Add shifts to your calendar (board E-Calendar): "Your calendar link" with its status chip, the keep-it-private note,
 * the one-time link and the card's one main action; the setup steps per calendar app; Manage link (Get a new link, Turn off
 * link), each reviewed first. Every message about the link is the card's own status line, present from the first render.
 * Same client owner: the last status stays on screen while a check or a command runs. */
export function EmployeeCalendarB({status, url, paused, busy, notice, pendingKind, onCommand, onCopy, onRetry, confirmation, open, onOpen, onAsk, onCancel, onConfirm, feedbackRef, confirmRef, resetRef, revokeRef}: CalendarBProps) {
  const available = !paused && status && 'authority' in status, active = available && status.state === 'active';
  // A request whose result is unknown, once nothing is running: only Retry original request is offered.
  const recovering = !!pendingKind && !busy;
  const copy = accountCopy(usePortalLang()), t = copy.calendar, c = copy.common;
  const back = useAccountBack({href: '/app/more', label: c.more});
  // The button pressed last keeps its place and focus while its command runs (aria-disabled, no second press).
  const [pressed, setPressed] = useState<string | null>(null);
  const currentUrl = active ? url : null, confirmationCurrent = active && !busy && !recovering && confirmation && confirmation.generation === status.generation;
  // Final polish, round 2 (M2): a setting's state in a card header has one look, the chip: teal while it is on ("Active",
  // "On"), grey while it is off or unavailable, as on Alerts on this device. (Final review C, row 16, drew "Off" as words.)
  const chip = !available ? null : active ? <BChip tone="teal">{t.active}</BChip> : <BChip>{status.state === 'revoked' ? t.turnedOff : t.off}</BChip>;
  // One line for every message: the state while there is no status to show, else the latest event (one per event).
  const line = paused ? t.paused : busy && !notice ? t.saving : !status ? t.checking : !available ? status.state === 'unauthorized' ? t.unauthorized : t.failed : notice;
  // The card's standing explanation, while no event message says it already.
  const standing = !available || notice ? null : recovering ? t.unknown : active ? currentUrl ? null : t.shownOnce : status.state === 'revoked' ? t.revoked : null;
  const main = !available ? null : busy ? pressed ? {label: pressed, run: () => {}} : null
    : recovering ? {label: t.retry, run: onRetry}
    : active ? currentUrl ? {label: t.copy, run: onCopy} : null
    : status.canIssue ? {label: t.create, run: () => onCommand('ISSUE')} : null;
  return <BScreen back>
    <BHero back={back} title={t.title} titleId="b-calendar-title" sub={t.sub} />
    <BStack>
      <section className="b-card" aria-labelledby="b-calendar-heading">
        <div className="b-card__h"><h2 id="b-calendar-heading">{t.subscription}</h2>{chip}</div>
        <div className="eb-body">
          {/* Phase 9 (spec 2.2): privacy information is the kit's teal callout with ShieldCheck (no circle in a tint). */}
          {available ? <BCallout tone="teal" icon="privacy" title={t.privateTitle}>{t.privateText}</BCallout> : null}
          {currentUrl ? <CalendarLinkField id="b-calendar-link" label={t.linkLabel} hint={t.linkHint} url={currentUrl} /> : null}
          {standing ? <p className="eb-para">{standing}</p> : null}
          {available && !status.canIssue && !active ? <p className="eb-para">{t.noLocation}</p> : null}
          <p ref={feedbackRef} id="b-calendar-status" className="eb-para eb-live" role="status" tabIndex={-1}>{line}</p>
          {main ? <BButton kind="teal" big full keepFocus busy={busy} busyLabel={t.saving} onClick={() => { setPressed(main.label); main.run(); }}>{main.label}</BButton>
            : status && !paused && !available ? status.state === 'unauthorized' ? <BButtonLink href="/login" kind="teal" full>{c.signIn}</BButtonLink> : <BRetryButton kind="teal" full onClick={onRetry}>{c.tryAgain}</BRetryButton> : null}
        </div>
        {active ? <p className="eb-help-note">{t.calendarDelay} <Link className="eb-help-note__a" href="/app/schedule">{t.currentSchedule}</Link></p> : null}
      </section>
      {available ? <>
        <BCard title={t.providers} id="b-calendar-providers">
          <ul className="b-list">{CALENDAR_PROVIDERS.map(provider => {
            const expanded = open === provider.id, said = t.provider[provider.id];
            return <li className="b-li" key={provider.id}>
              <button type="button" className="b-row b-row--link eb-expand" aria-expanded={expanded} aria-controls={'b-calendar-steps-' + provider.id} onClick={() => onOpen(expanded ? null : provider.id)}>
                {/* Phase 4 (EM-017): each calendar's row leads with the calendar glyph, as every row that opens does. */}
                <BIcon tone="grey"><CalendarPlusIcon weight="bold" /></BIcon>
                <span className="b-row__tx"><span className="b-row__t"><span className="b-row__tt">{provider.name}</span></span><span className="b-row__s">{said.detail}</span></span>
                <CaretDownIcon className="b-chev eb-expand__caret" size={18} weight="bold" aria-hidden="true" />
              </button>
              {expanded ? <div className="eb-steps" id={'b-calendar-steps-' + provider.id}><ol>{said.steps.map(step => <li key={step}>{step}</li>)}</ol>
                <a className="eb-textlink" href={provider.guide[1]} target="_blank" rel="noreferrer">{said.guide}{c.opensNewTab}</a></div> : null}
            </li>;
          })}</ul>
        </BCard>
        {confirmationCurrent ? <div ref={confirmRef} id="b-calendar-link-confirmation" className="b-card" role="group" aria-labelledby="b-calendar-confirm-title" tabIndex={-1}>
          <div className="b-card__h"><h2 id="b-calendar-confirm-title">{confirmation.kind === 'ROTATE' ? t.rotateTitle : t.revokeTitle}</h2></div>
          <div className="eb-body"><p className="eb-para">{confirmation.kind === 'ROTATE' ? t.rotateText : t.revokeText}</p>
            <div className="eb-btns"><BButton kind="quiet" onClick={onCancel}>{t.keep}</BButton><button type="button" className="b-btn eb-btn-danger" onClick={() => { setPressed(null); onConfirm(); }}>{confirmation.kind === 'ROTATE' ? t.newLink : t.turnOff}</button></div></div>
        </div> : active && !recovering ? <CalendarManageCard title={t.manage} newLink={t.newLink} newLinkSub={t.newLinkSub} turnOff={t.turnOff} canIssue={status.canIssue} busy={busy}
          onAsk={onAsk} resetRef={resetRef} revokeRef={revokeRef} /> : null}
      </> : null}
    </BStack>
  </BScreen>;
}

type AlertsBProps = {snapshot: DeviceSnapshot | null; paused: boolean; enabled: boolean; canInstall: boolean; confirm: boolean; onEnable(): void; onRefresh(): void; onPostpone(): void; onInstall(): void;
  onReview(): void; onKeep(): void; onTurnOff(): void; onTest(): void; installMessage?: string; ending?: boolean;
  confirmationRef?: RefObject<HTMLDivElement | null>; feedbackRef?: RefObject<HTMLDivElement | null>; turnOffRef?: RefObject<HTMLButtonElement | null>};

/** Alerts on this device (board E-NotificationSettings): one card with the state chip, what it means, its messages and
 * its actions: one solid teal main action (Turn on, Review setup, Add to Home Screen or Check again), Test notification as
 * a quiet button, Turn off alerts as a quiet red text row; turning off is reviewed first. The state line and the message
 * line are status regions from the first render. The device owner and its commands are the page's own. */
export function EmployeeAlertsB({confirmationRef, feedbackRef, turnOffRef, ending, ...p}: AlertsBProps) {
  const s = p.snapshot, allowed = p.enabled && !p.paused && !s?.accessChanged, state = allowed ? s?.state : null, busy = state === 'loading' || state === 'pending', cleanup = !!s?.cleanupPending;
  const lang = usePortalLang(), copy = accountCopy(lang), t = copy.alerts, c = copy.common;
  const back = useAccountBack({href: '/app/notifications', label: c.notifications});
  // The main button pressed last keeps its place and focus while its request runs (aria-disabled, no second press).
  const [pressed, setPressed] = useState<string | null>(null);
  const title = !p.enabled ? t.tNotEnabled : p.paused ? t.tPaused : s?.accessChanged ? t.tAccess : !s ? t.tChecking : cleanup ? t.tCleanup : state === 'enabled' ? t.tOn : state === 'denied' ? t.tDenied : state === 'revoked' ? t.tRevoked : state === 'install' ? t.tInstall : state === 'unavailable' ? t.tUnavailable : state === 'error' ? t.tError : busy ? t.tChecking : t.tOff;
  const chip = !p.enabled ? <BChip>{c.unavailable}</BChip> : !allowed || !s || busy ? null : cleanup ? <BChip tone="amber">{c.check}</BChip> : state === 'enabled' ? <BChip tone="teal">{t.on}</BChip> : state === 'denied' ? <BChip tone="red">{t.blocked}</BChip> : state === 'error' || state === 'revoked' ? <BChip tone="amber">{c.check}</BChip> : <BChip>{t.off}</BChip>;
  const settled = allowed && s && !busy && !p.confirm;
  const recheck = settled && (state === 'error' || state === 'denied' || state === 'unavailable' || cleanup);
  const main = allowed && s && busy ? pressed ? {label: pressed, run: () => {}} : null
    : settled && (state === 'ready' || state === 'dismissed') ? {label: state === 'dismissed' ? t.reviewSetup : t.turnOn, run: p.onEnable}
    : settled && state === 'install' && p.canInstall ? {label: t.addHome, run: p.onInstall}
    : recheck ? {label: t.checkAgain, run: p.onRefresh} : null;
  const turnOff = settled && (state === 'enabled' || state === 'revoked' || state === 'error' || state === 'denied' && s.server.enabled);
  const test = settled && !cleanup && state === 'enabled' && s.server.localOwned && s.server.testAllowed;
  const text = !p.enabled ? t.xNotEnabled
    : p.paused ? t.xPaused
    : s?.accessChanged ? <><Link className="eb-textlink" href="/login">{t.xSignInAgain}</Link>{t.xAccessRest}</>
    : !s || busy ? state === 'pending' ? t.xPending : t.xChecking
    : cleanup ? t.xCleanup : state === 'enabled' ? t.xOn : state === 'denied' ? t.xDenied : state === 'revoked' ? t.xRevoked : state === 'install' ? t.xInstall : state === 'unavailable' ? t.xUnavailable : state === 'error' ? t.xError : state === 'dismissed' ? t.xDismissed : t.xReady;
  // "Your notifications always stay in NEVORA…" only while alerts are off here (unavailable says it in its own words).
  const offNote = settled && !cleanup && (state === 'ready' || state === 'dismissed' || state === 'denied' || state === 'install');
  // Phase 9 (spec 2.2): a message's tone follows the card's chip: amber where it says Check (setup could not finish,
  // turn-off pending), teal information otherwise. It is the card's own line now, not a callout under the card.
  const message = allowed && s?.message ? <BCallout tone={cleanup || state === 'error' ? 'amber' : 'teal'}>{cleanup ? deviceAlertsCopy[lang].turnOffPending : state === 'error' ? t.setupFailed : deviceFeedback(s.message, lang)}</BCallout> : null;
  const installed = allowed && p.installMessage ? <BCallout tone="teal">{deviceFeedback(p.installMessage, lang)}</BCallout> : null;
  return <BScreen back>
    <BHero back={back} title={t.title} titleId="b-alerts-title" sub={t.sub} />
    <BStack>
      {ending ? <BCard><p className="b-state eb-pad" role="status">{c.signingOut}</p></BCard> : <>
        <section className="b-card" id="b-device-card" tabIndex={-1} aria-labelledby="b-device-card-title"
          data-device-state={!p.enabled ? 'disabled' : p.paused ? 'paused' : s?.accessChanged ? 'denied' : state ?? 'loading'}>
          <div className="b-card__h"><h2 id="b-device-card-title">{t.device}</h2>{chip}</div>
          <div className="b-notice eb-notice"><BIcon tone="grey"><BellIcon weight="bold" /></BIcon><span className="b-notice__tx">
            <span className="b-notice__t">{title}</span><span className="b-notice__s" role="status">{text}</span></span></div>
          {state === 'install' && s ? <p className="eb-para eb-pad">{s.capabilities.requiresStandalone ? t.installSafari : t.installOther}</p> : null}
          <div className="eb-body eb-body--acts eb-alerts-acts">
            {main ? <BButton kind="teal" big full keepFocus busy={busy} onClick={() => { setPressed(main.label); main.run(); }}>{main.label}</BButton> : null}
            {test ? <BButton kind="quiet" full onClick={p.onTest}>{t.test}</BButton> : null}
            {turnOff ? <button type="button" ref={turnOffRef} className="eb-textbtn eb-textbtn--danger" onClick={cleanup ? p.onTurnOff : p.onReview}>{cleanup ? t.retryTurnOff : t.turnOff}</button> : null}
            {settled && state === 'ready' ? <button type="button" className="eb-textbtn" onClick={p.onPostpone}>{t.notNow}</button> : null}
            <div ref={feedbackRef} tabIndex={-1} className="eb-live" role="status">{message}{installed}</div>
          </div>
          {offNote ? <BCardNote>{t.xNotEnabled}</BCardNote> : null}
        </section>
        {allowed && p.confirm && !busy ? <div ref={confirmationRef} className="b-card" tabIndex={-1} role="group" aria-labelledby="b-device-turnoff-title">
          <div className="b-card__h"><h2 id="b-device-turnoff-title">{t.confirmTitle}</h2></div>
          <div className="eb-body"><p className="eb-para">{t.confirmText}</p>
            <div className="eb-btns"><BButton kind="quiet" onClick={p.onKeep}>{t.keep}</BButton><button type="button" className="b-btn eb-btn-danger" onClick={() => { setPressed(null); p.onTurnOff(); }}>{t.turnOff}</button></div></div>
        </div> : null}
      </>}
    </BStack>
  </BScreen>;
}

/** Delete account (board E-DeleteAccount), the parts that aren't the form: what we delete and what your workplace keeps
 * (the form follows this screen, b-keep); the receipt; or the signed-out and changed-account outcomes. */
export function EmployeeDeleteB({state, period, workplace, outcomeRef, missingPeriod, support, keptHref = '/app/profile/account-deletion', profileHref = '/app/profile#profile-account-deletion', owner = false, lastOwner = false}: {
  state: DeletionFormState; period: string | null; workplace?: string | null; outcomeRef?: RefObject<HTMLDivElement | null>;
  /** Owners and Managers (Phase 2): where "What may be kept" opens, the Owner's workspace sentence, and the LAST_OWNER card. */
  keptHref?: string; profileHref?: string; owner?: boolean;
  /** The LAST_OWNER card shows under this band, drawn once by the page (deletion.tsx). */ lastOwner?: boolean;
  /** The unresolved-fact marker the page shows for a missing period. */
  missingPeriod: ReactNode; support: (reference?: string) => ReactNode;
}) {
  const receipt = state.kind === 'received' || state.kind === 'duplicate', ended = state.kind === 'signed_out' || state.kind === 'changed' || lastOwner;
  const within = period ?? missingPeriod;
  const copy = accountCopy(usePortalLang()), t = copy.deletion;
  return <BScreen back={!receipt && !ended}>
    {/* Review B6 (NV-159): a form's screen hides the tab bar, the bell and the avatar (account.css). */}
    {!receipt && !ended ? <span className="eb-form" hidden /> : null}
    <BHero back={!receipt && !ended ? {href: profileHref, label: copy.common.profile} : undefined} title={receipt ? t.requested : t.title} titleId="b-deletion-title"
      sub={receipt || ended ? undefined : t.sub} />
    <BStack>
      {lastOwner ? null : receipt ? <>
        <div className="b-card" ref={outcomeRef} tabIndex={-1} role="group" aria-labelledby="b-deletion-done-title">
          <div className="b-card__h"><h2>{t.yourRequest}</h2><BChip tone="teal">{t.received}</BChip></div>
          <div className="eb-body"><p className="eb-lead" id="b-deletion-done-title">{state.kind === 'received' ? t.receivedLead : t.duplicateLead}</p><p className="eb-para">{t.keepReference}</p>
            <Reference key={state.reference} reference={state.reference} confirmedAt={state.confirmedAt} /></div>
        </div>
        <BCard title={t.next} id="b-deletion-next">
          <ul className="b-list">
            <Point icon={<SignOutIcon weight="bold" />} tone="red" title={t.signedOutTitle} text={t.signedOutText} />
            <Point icon={<ClockIcon weight="bold" />} title={t.deleteTitle} text={<>{t.aimBefore}{within}{t.aimAfter}</>} />
            <Point icon={<BriefcaseIcon weight="bold" />} title={t.jobTitle} text={t.jobText} />
          </ul>
          <BCardNote>{t.askBefore}{support(state.reference)}{t.askAfter}</BCardNote>
        </BCard>
        <form action={logout}><BButton type="submit" kind="teal" big full>{t.done}</BButton></form>
      </> : ended ? <div className="b-card" ref={outcomeRef} tabIndex={-1} role="group" aria-labelledby="b-deletion-ended-title">
        <div className="eb-body"><h2 className="eb-lead" id="b-deletion-ended-title">{state.kind === 'signed_out' ? t.endedSignedOut : t.endedChanged}</h2>
          <p className="eb-para">{state.kind === 'signed_out' ? t.endedSignedOutText : t.endedChangedText}</p>
          <BButtonLink href={state.kind === 'signed_out' ? '/login' : '/app/profile'} kind="teal" full>{state.kind === 'signed_out' ? copy.common.signIn : t.goProfile}</BButtonLink></div>
      </div> : <>
        <BCard title={t.effects} id="b-deletion-effects">
          <ul className="b-list">
            <Point icon={<SignOutIcon weight="bold" />} tone="red" title={t.accessTitle} text={t.accessText} />
            <Point icon={<ClockIcon weight="bold" />} title={<>{t.within}{within}</>} text={t.contentText} />
          </ul>
        </BCard>
        <BCard title={t.kept(workplace ?? null)} id="b-deletion-kept">
          <p className="eb-para eb-para--lg eb-pad">{t.jobText}</p>
          {owner ? <p className="eb-para eb-pad">{t.workspaceBefore}{support()}{t.workspaceAfter}</p> : null}
          <ul className="b-list eb-list-top"><li className="b-li"><Link className="b-row b-row--link" href={keptHref}><span className="b-row__tx"><span className="b-row__t"><span className="b-row__tt">{t.mayBeKept}</span></span></span><Chev /></Link></li></ul>
        </BCard>
      </>}
    </BStack>
  </BScreen>;
}

function Point({icon, tone = 'grey', title, text}: {icon: ReactNode; tone?: 'grey' | 'red'; title: ReactNode; text: ReactNode}) {
  return <li className="b-li"><div className="b-notice eb-point"><BIcon tone={tone}>{icon}</BIcon><span className="b-notice__tx"><span className="b-notice__t">{title}</span><span className="b-notice__s">{text}</span></span></div></li>;
}

/** The deletion reference with Copy (the receipt's own; its copied note is local to the button). */
function Reference({reference, confirmedAt}: {reference: string; confirmedAt: string}) {
  const lang = usePortalLang(), t = accountCopy(lang).deletion;
  const [copied, setCopied] = useState<'pending' | 'yes' | 'no' | null>(null);
  const writing = useRef(false);
  const at = receivedAt(confirmedAt, ACCOUNT_LOCALE[lang]);
  async function copyReference() {
    if (writing.current) return;
    writing.current = true;
    setCopied('pending');
    try {
      await navigator.clipboard.writeText(reference);
      setCopied('yes');
    } catch {
      setCopied('no');
    } finally {
      writing.current = false;
    }
  }
  return <div className="eb-ref">
    <span className="eb-label">{t.reference}</span>
    <strong className="eb-ref__v ad-reference">{reference}</strong>
    {at ? <span className="b-row__s">{t.receivedAt(at)}</span> : null}
    <BButton kind="quiet" full keepFocus busy={copied === 'pending'} busyLabel={t.copying} onClick={copyReference}>{t.copyReference}</BButton>
    <p className="b-note eb-copied" role="status">{copied === 'yes' ? t.copied : copied === 'no' ? t.copyFailed : ''}</p>
  </div>;
}

/** Postgres timestamptz text ("2026-10-27 23:45:01.123456-04") as a local date and time, or null. */
export function receivedAt(text: string, locale = 'en-US') {
  const iso = text.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d\d)$/, '$1:00');
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Intl.DateTimeFormat(locale, {month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'}).format(time) : null;
}
