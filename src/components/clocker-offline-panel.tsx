'use client';

import { useEffect, useRef, useState } from 'react';
import { durationSentence } from '../lib/duration-format';
import type { BreakSelection, BreakType } from '../lib/clocker/break-types';
import type { OfflinePunchCommand } from '../lib/clocker/offline-contract';
import type { OfflineCaptureGrant } from '../lib/clocker/offline-journal.browser';
import { offlineActions, offlineCommand, offlineState } from '../lib/clocker/offline-kiosk';
import type { PunchAction } from '../lib/clocker/punch-types';
import { CLOCKER_RECEIPT_CLEAR_MS } from './clocker-privacy';
import { ClockerIcon, type ClockerIconName } from './clocker-icon';
import { useClockerCopy, useClockerIntlLocale, useClockerKeepNames } from './clocker-language';
import { shortTime } from './clocker-receipt';
import { DoneTick } from './owner-b/b-glyphs';
import styles from './clocker.module.css';

/** The offline punch screen (Dec 8, 2026; Codex contract "Clocker during outages"). The person proved their PIN against the
 * copy this tablet kept the last time they used it online. What they press is saved on this tablet and sent when the
 * connection returns, so nothing here says it is recorded: the receipt says "saved on this tablet", and that their hours
 * update after it is sent. Same anatomy as the online clock screen (clocker-punch-panel.tsx). */
export type OfflineSave = (command: ReturnType<typeof offlineCommand>) => Promise<OfflinePunchCommand | null>;
type Mode = 'ready' | 'select-break' | 'confirm-out' | 'saving' | 'saved' | 'storage';

const labels: Record<PunchAction, string> = { CLOCK_IN: 'Clock in', START_BREAK: 'Start break', END_BREAK: 'End break', CLOCK_OUT: 'Clock out' };
const icons: Record<PunchAction, ClockerIconName> = { CLOCK_IN: 'clock-in', START_BREAK: 'break', END_BREAK: 'resume', CLOCK_OUT: 'clock-out' };
export const OFFLINE_SAVED_TITLES: Record<PunchAction, string> = {
  CLOCK_IN: 'Clock in saved on this tablet', START_BREAK: 'Break start saved on this tablet',
  END_BREAK: 'Break end saved on this tablet', CLOCK_OUT: 'Clock out saved on this tablet',
};
const chips = { out: 'Off clock', in: 'Clocked in', break: 'On break' } as const;
const breakIcon = (category: string): ClockerIconName => category === 'REST' ? 'rest' : category === 'MEAL' ? 'meal' : 'break';

function since(value: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(value).getTime()) / 60000));
  return minutes < 1 ? 'under a minute' : durationSentence(minutes);
}

export function ClockerOfflinePanel({ capture, pending, timeZone, onSave, onDone }: {
  capture: OfflineCaptureGrant; pending: readonly OfflinePunchCommand[]; timeZone: string; onSave: OfflineSave; onDone: () => void;
}) {
  const t = useClockerCopy(), keep = useClockerKeepNames(), locale = useClockerIntlLocale();
  const [mode, setMode] = useState<Mode>('ready'), [saved, setSaved] = useState<OfflinePunchCommand | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const heading = useRef<HTMLHeadingElement>(null), busy = useRef(false);
  const state = offlineState(capture, pending);
  const breakTypes: BreakType[] = capture.breakTypes.filter(type => type.active);
  const allowed = offlineActions(state, breakTypes);
  // One teal action for the likeliest next step, as online: End break on a break, otherwise Clock out once clocked in.
  const lead = (['END_BREAK', 'CLOCK_OUT', 'CLOCK_IN'] as PunchAction[]).find(action => allowed.includes(action));
  const actions = lead ? [lead, ...allowed.filter(action => action !== lead)] : allowed;

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [mode]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (mode !== 'saved') return;
    const timer = window.setTimeout(onDone, CLOCKER_RECEIPT_CLEAR_MS); return () => clearTimeout(timer);
  }, [mode, onDone]);

  async function act(action: PunchAction, selection?: BreakSelection) {
    if (busy.current || !allowed.includes(action)) return;
    busy.current = true; setMode('saving');
    try {
      const command = await onSave(offlineCommand(action, state, crypto.randomUUID(), selection));
      if (!command) { setMode('storage'); return; }
      setSaved(command); setMode('saved');
    } finally { busy.current = false; }
  }

  const title = mode === 'saved' && saved ? OFFLINE_SAVED_TITLES[saved.action] : mode === 'confirm-out' ? 'Clock out?'
    : mode === 'select-break' ? 'Choose a break' : mode === 'saving' ? 'Saving on this tablet…'
    : mode === 'storage' ? 'This tablet can’t save punches' : 'Record your time';
  const ring: [ClockerIconName, 'amber' | 'red' | undefined] | null = mode === 'confirm-out' ? ['clock-out', 'amber']
    : mode === 'storage' ? ['stop', 'red'] : mode === 'saving' ? ['wait', undefined] : mode === 'ready' ? ['offline', 'amber'] : null;
  const savedAt = saved ? shortTime(saved.tabletRecordedAt, timeZone, now, locale) : '';

  return <div className={styles.content} aria-busy={mode === 'saving'} data-clocker-state={mode} data-clocker-offline-panel="" data-align={mode === 'ready' || mode === 'select-break' ? 'start' : 'center'}>
    {mode === 'saved' ? <span className={styles.check}><DoneTick size={52}/></span>
      : ring ? <span className={styles.ring} data-tone={ring[1]}><ClockerIcon name={ring[0]} size={28} mark/></span> : null}
    <h1 ref={heading} tabIndex={-1} className={styles.title}>{t(title)}</h1>

    {mode === 'ready' ? <>
      <div className={styles.strow} data-offline="">
        <p data-clocker-status className={styles.chip} data-state={state.status === 'break' ? 'break' : state.status === 'in' ? 'on' : 'off'}>{t(chips[state.status])}</p>
        {state.status !== 'out' && state.since ? <p className={styles.detail}>{t('Since')} <time dateTime={state.since}>{shortTime(state.since, timeZone, now, locale)}</time> · <span className={styles.ago}>{t('{elapsed} ago', { elapsed: since(state.since, now) === 'under a minute' ? t('under a minute') : since(state.since, now) })}</span></p> : null}
      </div>
      <div role="status" data-clocker-notice data-clocker-offline="" className={styles.note} data-tone="amber"><ClockerIcon name="offline" size={20} mark/>
        <p><strong>{t('This tablet is offline.')}</strong>{t('What you record is saved on this tablet and sent to NEVORA when the connection returns.')}</p></div>
      <div className={styles.acts}>{actions.map((action, index) => <button key={action} type="button" data-clocker-action className={styles.act} data-kind={index === 0 ? 'primary' : 'secondary'} aria-label={t(labels[action])}
        onClick={() => action === 'CLOCK_OUT' ? setMode('confirm-out') : action === 'START_BREAK' ? setMode('select-break') : void act(action)}>
        <span className={styles.actIcon}><ClockerIcon name={icons[action]} size={28} mark/></span>
        <span className={styles.actText}>{t(labels[action])}</span>
        <ClockerIcon name="arrow" size={22}/></button>)}</div>
      <div className={styles.panelFoot}>
        <button type="button" className={styles.btn} data-kind="secondary" onClick={onDone}>{t('Done')}</button>
        <p className={styles.clears}>{t('This screen clears after 30 seconds.')}</p>
      </div>
    </> : null}

    {mode === 'select-break' ? <>
      <p className={styles.lead}>{keep(t('Your break doesn’t end on its own. Tap End break when you’re back.'))}</p>
      <div className={styles.acts}>{breakTypes.map(type => <button key={type.id} type="button" className={styles.act} data-kind="secondary" aria-label={t('Start {name}', { name: type.name })} onClick={() => void act('START_BREAK', type)}>
        <span className={styles.actIcon}><ClockerIcon name={breakIcon(type.category)} size={28} mark/></span>
        <span className={styles.actText}>{type.name}</span>
        <ClockerIcon name="arrow" size={22}/></button>)}</div>
      <div className={styles.stack}><button type="button" className={styles.btn} data-kind="secondary" onClick={() => setMode('ready')}>{t('Back')}</button></div>
      <p className={styles.clears}>{t('This screen clears after 30 seconds.')}</p>
    </> : null}

    {mode === 'confirm-out' ? <>
      <p className={styles.smsg}>{t('Your shift ends at the time this tablet saves.')}</p>
      {state.status === 'break' ? <p data-clocker-notice className={styles.msg} data-tone="amber"><ClockerIcon name="warning" size={18}/><span>{t('This will also end your current break.')}</span></p> : null}
      <div className={styles.stack}>
        <button type="button" className={styles.btn} data-kind="primary" onClick={() => void act('CLOCK_OUT')}>{t('Confirm clock out')}</button>
        <button type="button" className={styles.btn} data-kind="secondary" onClick={() => setMode('ready')}>{t(state.status === 'break' ? 'Stay on break' : 'Stay clocked in')}</button>
      </div>
      <p className={styles.clears}>{t('This screen clears after 30 seconds.')}</p>
    </> : null}

    {mode === 'saving' ? <><span className={styles.progress} aria-hidden="true"><i/></span><p role="status" className={styles.smsg}>{t('Keep this screen open while it saves.')}</p></> : null}

    {mode === 'saved' && saved ? <>
      <p role="status" className={styles.smsg} data-clocker-saved-offline=""><time dateTime={saved.tabletRecordedAt}>{savedAt}</time> · {t('by this tablet’s clock')}</p>
      <p className={styles.lead}>{t('It’s sent to NEVORA when the connection returns. Your hours update after that.')}</p>
      <div className={styles.stack}><button type="button" className={styles.btn} data-kind="secondary" onClick={onDone}>{t('Done')}</button></div>
    </> : null}

    {mode === 'storage' ? <>
      <p role="alert" className={styles.smsg}>{t('Nothing was saved. Tell a manager so your time gets recorded.')}</p>
      <div className={styles.stack}><button type="button" className={styles.btn} data-kind="primary" onClick={onDone}>{t('Done')}</button></div>
    </> : null}
  </div>;
}
