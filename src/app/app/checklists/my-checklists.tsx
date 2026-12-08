'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {CorpBody, CorpCard} from '@/components/corp/corp';
import {BBusyLabel, BState} from '@/components/owner-b/b-kit';
import type {StaffTask} from '@/lib/staff-tasks/types';
import type {PortalLang} from '@/lib/i18n/portal-lang';
import {CHECKLISTS_COPY, type ChecklistsCopy} from './checklists-copy';
import {checklistState, clockAt, problemText, problemTone, stateChip} from './checklists-model';
import {CheckBox, ChecklistRing, ResultLine, StateChip} from './checklist-parts';
import {run} from './checklists-run';

type Note = {itemId?: string; tone: 'green' | 'amber' | 'red'; text: string};

/** An Employee's or Lead's checklists today (the iPhone's Home card and checklist screen): tap each item, then Mark as
 * done. Each tap is saved on its own, in order; one that met someone else's change reloads the day and says so. */
export function MyChecklists({tasks, authority, timeZone, lang, readAt}: {tasks: StaffTask[] | null; authority: string; timeZone: string; lang: PortalLang; readAt: string}) {
  const t = CHECKLISTS_COPY[lang], router = useRouter();
  const [notes, setNotes] = useState<Record<string, Note | undefined>>({});
  if (!tasks) return <CorpCard as="div"><CorpBody><BState kind="failed" title={t.myFailed} line={t.failedLine}
    action={{label: t.tryAgain, retry: true, onClick: () => { router.refresh(); return new Promise(r => setTimeout(r, 600)); }}}/></CorpBody></CorpCard>;
  if (!tasks.length) return <CorpCard as="div"><CorpBody><BState kind="empty" title={t.noneToday} line={t.noneTodayLine}/></CorpBody></CorpCard>;
  const note = (id: string, n?: Note) => setNotes(all => ({...all, [id]: n}));
  return <div className="ck-mine">
    {tasks.map(task => <MyTask key={`${task.id}:${task.revision}`} task={task} t={t} lang={lang} timeZone={timeZone} now={new Date(readAt)} authority={authority}
      note={notes[task.id]} setNote={n => note(task.id, n)} reload={() => router.refresh()}/>)}
  </div>;
}

function MyTask({task, t, lang, timeZone, now, authority, note, setNote, reload}: {task: StaffTask; t: ChecklistsCopy; lang: PortalLang; timeZone: string; now: Date; authority: string;
  note?: Note; setNote: (n?: Note) => void; reload: () => void}) {
  const [revision, setRevision] = useState(task.revision), [checked, setChecked] = useState(task.checkedItemIds);
  const [status, setStatus] = useState(task.status), [busy, setBusy] = useState<string | null>(null);
  const live = {...task, revision, checkedItemIds: checked, status, completedAt: status === 'COMPLETED' ? task.completedAt ?? new Date().toISOString() : task.completedAt};
  const count = task.checklist.filter(i => checked.includes(i.id)).length, all = count === task.checklist.length;
  const state = checklistState(live, count, timeZone, lang, now), chip = stateChip(state, t);
  const closed = status === 'COMPLETED' || status === 'CANCELLED', headingId = `ck-${task.id}`;

  async function toggle(itemId: string) {
    if (busy || closed) return;
    const on = !checked.includes(itemId);
    setBusy(itemId); setNote(undefined);
    const result = await run({kind: 'CHECK_ITEM', operationId: crypto.randomUUID(), authority, taskId: task.id, expectedRevision: revision, itemId, checked: on});
    setBusy(null);
    if (result.ok) { setRevision(result.revision); setChecked(list => on ? [...list, itemId] : list.filter(x => x !== itemId)); return; }
    setNote({itemId, tone: problemTone(result.problem), text: problemText(result.problem, t, false)});
    if (result.problem === 'changed' || result.problem === 'unconfirmed' || result.problem === 'denied') reload();
  }
  async function complete() {
    if (busy || !all) return;
    setBusy('complete'); setNote(undefined);
    const result = await run({kind: 'COMPLETE', operationId: crypto.randomUUID(), authority, taskId: task.id, expectedRevision: revision});
    setBusy(null);
    if (result.ok) { setRevision(result.revision); setStatus('COMPLETED'); setNote({tone: 'green', text: t.ownerSees}); return; }
    setNote({tone: problemTone(result.problem), text: problemText(result.problem, t, false)});
    if (result.problem === 'changed' || result.problem === 'unconfirmed' || result.problem === 'denied') reload();
  }

  return <CorpCard id={`checklist-${task.id}`} ariaLabel={task.title}>
    <div className="ck-mine__head">
      <ChecklistRing checked={count} total={task.checklist.length} done={status === 'COMPLETED'} late={state.kind === 'late'}/>
      <div className="ck-mine__title"><h2 id={headingId}>{task.title}</h2>
        <p>{status === 'COMPLETED' && live.completedAt ? t.doneAt(clockAt(live.completedAt, timeZone, lang)) : t.dueBy(clockAt(task.dueAt, timeZone, lang))}</p></div>
      <StateChip text={chip.text} tone={chip.tone} state={state}/>
    </div>
    {task.description ? <p className="ck-note ck-mine__note">{task.description}</p> : null}
    <ul className="ck-checks" aria-labelledby={headingId}>
      {task.checklist.map(item => { const on = checked.includes(item.id), mine = note?.itemId === item.id;
        return <li key={item.id}>
          <button type="button" role="checkbox" aria-checked={on} className="ck-check" disabled={closed || (!!busy && busy !== item.id)} aria-busy={busy === item.id || undefined}
            aria-describedby={mine ? `${headingId}-${item.id}-note` : undefined} onClick={() => toggle(item.id)}>
            <CheckBox checked={on} locked={closed}/><span className="ck-check__label">{item.label}</span>
          </button>
          {mine && note ? <ResultLine tone={note.tone} id={`${headingId}-${item.id}-note`}>{note.text}</ResultLine> : null}
        </li>; })}
    </ul>
    <div className="ck-mine__foot">
      {status === 'CANCELLED' ? <p className="ck-hint">{t.ownerSkipped}</p>
        : status === 'COMPLETED' ? (note && !note.itemId ? <ResultLine tone={note.tone}>{note.text}</ResultLine> : null)
        : <>
          {note && !note.itemId ? <ResultLine tone={note.tone}>{note.text}</ResultLine> : !all ? <p className="ck-hint" id={`${headingId}-hint`}>{t.checkEvery}</p> : null}
          <button type="button" className="c-btn ck-done" disabled={!all || !!busy} aria-busy={busy === 'complete' || undefined}
            aria-describedby={!all ? `${headingId}-hint` : undefined} onClick={complete}><BBusyLabel busy={busy === 'complete'} busyLabel={t.saving}>{t.markDone}</BBusyLabel></button>
        </>}
    </div>
  </CorpCard>;
}
