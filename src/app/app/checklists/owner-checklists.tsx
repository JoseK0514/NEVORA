'use client';
import {useId, useRef, useState, type FormEvent} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {CaretLeftIcon} from '@phosphor-icons/react/dist/ssr/CaretLeft';
import {CaretRightIcon} from '@phosphor-icons/react/dist/ssr/CaretRight';
import {CaretDownIcon} from '@phosphor-icons/react/dist/ssr/CaretDown';
import {PlusIcon} from '@phosphor-icons/react/dist/ssr/Plus';
import {MinusIcon} from '@phosphor-icons/react/dist/ssr/Minus';
import {ArrowUpIcon} from '@phosphor-icons/react/dist/ssr/ArrowUp';
import {ArrowDownIcon} from '@phosphor-icons/react/dist/ssr/ArrowDown';
import {WarningCircleIcon} from '@phosphor-icons/react/dist/ssr/WarningCircle';
import {CorpBody, CorpCard} from '@/components/corp/corp';
import {BBusyLabel, BChip, BState} from '@/components/owner-b/b-kit';
import {run} from './checklists-run';
import type {StaffTask, StaffTaskCommand, TaskDraft, TaskTemplate} from '@/lib/staff-tasks/types';
import type {PortalLang} from '@/lib/i18n/portal-lang';
import {CHECKLISTS_COPY, type ChecklistsCopy} from './checklists-copy';
import {addDays, checklistState, clean, clockAt, clockOf, dayLabel, draftProblems, isOverdue, longDay, needsDays, personName,
  problemText, problemTone, repeats, shortDay, stateChip, worksAt, type ChecklistProblem, type DraftProblem, type Person, type Place} from './checklists-model';
import {CheckBox, ChecklistRing, ResultLine, StateChip} from './checklist-parts';

export type OwnerChecklistsData = {places: Place[]; people: Person[]; tasks: StaffTask[]; templates: TaskTemplate[]};
type Outcome = {tone: 'green' | 'amber' | 'red'; text: string};

/** The Owner's and Manager's checklists on the web: a day's results for the team (today first, 30 days either way), the
 * checklists themselves, and New checklist. What the server answers is what the page says; a write that changed under
 * someone else's edit reloads and says so. */
/** `readAt`: when the server read the day; late is judged against it, so the page and its hydration agree (a refresh moves it on). */
export function OwnerChecklists({data, authority, timeZone, date, today, lang, readAt}: {data: OwnerChecklistsData | null; authority: string; timeZone: string; date: string; today: string; lang: PortalLang; readAt: string}) {
  const t = CHECKLISTS_COPY[lang], router = useRouter();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [editing, setEditing] = useState(false), [editingTemplate, setEditingTemplate] = useState<TaskTemplate | null>(null), [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const outcomeRef = useRef<HTMLDivElement>(null), newButton = useRef<HTMLButtonElement>(null);
  const report = (o: Outcome) => { setOutcome(o); router.refresh(); requestAnimationFrame(() => outcomeRef.current?.focus()); };
  const fail = (p: ChecklistProblem) => ({tone: problemTone(p), text: problemText(p, t, true)} as Outcome);

  if (!data) return <CorpCard as="div"><CorpBody><BState kind="failed" title={t.failedTitle} line={t.failedLine}
    action={{label: t.tryAgain, retry: true, onClick: () => { router.refresh(); return new Promise(r => setTimeout(r, 600)); }}}/></CorpBody></CorpCard>;

  const place = (id: string) => data.places.find(p => p.id === id)?.name;
  const person = (id: string) => data.people.find(p => p.id === id);
  const templates = data.templates.filter(x => !x.archived);
  const tasks = data.tasks.filter(x => x.businessDate === date);
  const due = date === today ? templates.filter(x => needsDays(x, today)) : [];
  const now = new Date(readAt), late = tasks.filter(x => isOverdue(x, now)).length;
  const groups = [...new Set(tasks.map(x => x.locationId))].sort((a, b) => (place(a) ?? a).localeCompare(place(b) ?? b, lang));

  async function addNextDays() {
    setAdding(true); setOutcome(null);
    let problem: ChecklistProblem | null = null;
    for (const template of due) {
      let revision = template.revision;
      for (let round = 0; round < 3; round++) {
        const result = await run({kind: 'SYNC_TEMPLATE', operationId: crypto.randomUUID(), authority, templateId: template.id, expectedRevision: revision});
        if (!result.ok) { problem = result.problem; break; }
        revision = result.revision;
        if (!result.more) break;
      }
      if (problem) break;
    }
    setAdding(false);
    report(problem ? fail(problem) : {tone: 'green', text: t.daysAdded});
  }

  const dayHref = (d: string) => d === today ? '/app/checklists' : `/app/checklists?day=${d}`;
  const prev = addDays(date, -1), next = addDays(date, 1);
  return <>
    <nav className="ck-pager" aria-label={t.title}>
      {prev >= addDays(today, -30) ? <Link className="ck-pager__step" href={dayHref(prev)} aria-label={t.previousDay} scroll={false}><CaretLeftIcon weight="bold" aria-hidden="true"/></Link> : <span className="ck-pager__step" aria-hidden="true"/>}
      <p className="ck-pager__day" aria-live="polite"><strong>{date === today ? t.today : longDay(new Date(date + 'T12:00:00Z').getUTCDay(), lang)}</strong><span>{dayLabel(date, lang)}</span></p>
      {next <= addDays(today, 30) ? <Link className="ck-pager__step" href={dayHref(next)} aria-label={t.nextDay} scroll={false}><CaretRightIcon weight="bold" aria-hidden="true"/></Link> : <span className="ck-pager__step" aria-hidden="true"/>}
    </nav>
    {outcome ? <div ref={outcomeRef} tabIndex={-1} className="ck-outcome"><ResultLine tone={outcome.tone}>{outcome.text}</ResultLine></div> : null}
    {due.length ? <CorpCard as="div" id="checklists-needs-days"><CorpBody><div className="ck-needs">
      <ListGlyph/>
      <div className="ck-needs__main"><p className="ck-needs__t">{t.needsDays(due.length)}</p><p className="ck-needs__s">{t.needsDaysLine}</p>
        <button className="c-btn c-btn--secondary" type="button" disabled={adding} aria-busy={adding || undefined} onClick={addNextDays}><BBusyLabel busy={adding} busyLabel={t.adding}>{t.addDays}</BBusyLabel></button></div>
    </div></CorpBody></CorpCard> : null}
    {!templates.length && !tasks.length && !editing ? <CorpCard as="div"><CorpBody><BState kind="empty" title={t.emptyTitle} line={t.emptyLine}
      action={{label: t.newChecklist, onClick: () => setEditing(true)}}/></CorpBody></CorpCard> : <>
      <CorpCard id="checklists-day" label={date === today ? t.todays : t.thisDay} aside={late ? <BChip tone="red" dot>{t.late(late)}</BChip> : undefined}>
        {tasks.length ? groups.map(g => <div key={g} className="ck-group">
          {groups.length > 1 ? <h3 className="ck-group__t">{place(g)}</h3> : null}
          <ul className="c-rows ck-rows" aria-label={place(g)}>
            {tasks.filter(x => x.locationId === g).map(task => <li key={task.id}>
              <TaskRow task={task} person={person(task.assigneeId)} doneBy={task.completedBy ? person(task.completedBy) : undefined} place={place(task.locationId)} t={t} lang={lang} timeZone={timeZone} now={now} authority={authority}
                open={open === task.id} onToggle={() => setOpen(open === task.id ? null : task.id)} report={report} fail={fail}/>
            </li>)}
          </ul>
        </div>) : <CorpBody><p className="ck-none">{t.noneThisDay}</p></CorpBody>}
      </CorpCard>
      <CorpCard id="checklists-templates" label={t.yours} count={templates.length || undefined}>
        {editing ? <CorpBody><Editor key={editingTemplate?.id ?? "new"} template={editingTemplate} t={t} lang={lang} places={data.places} people={data.people} today={today} authority={authority}
          onDone={o => { setEditing(false); setEditingTemplate(null); report(o); requestAnimationFrame(() => newButton.current?.focus()); }}
          onCancel={() => { setEditing(false); setEditingTemplate(null); requestAnimationFrame(() => newButton.current?.focus()); }}/></CorpBody>
        : <ul className="c-rows ck-rows"><li><button ref={newButton} type="button" className="c-row ck-new" onClick={() => { setEditing(true); setOutcome(null); }}>
            <span className="ck-new__plus" aria-hidden="true"><PlusIcon weight="bold"/></span>
            <span className="c-row__main"><span className="c-row__title">{t.newChecklist}</span><span className="c-row__detail"><span>{t.newLine}</span></span></span>
          </button></li></ul>}
        {!editing ? <ul className="c-rows ck-rows" aria-label={t.yours}>
          {templates.map(template => <li key={template.id}>
            <TemplateRow template={template} person={person(template.draft.assigneeId)} place={place(template.draft.locationId)} t={t} lang={lang} authority={authority}
              onEdit={() => { setEditingTemplate(template); setEditing(true); }} open={open === template.id} onToggle={() => setOpen(open === template.id ? null : template.id)} report={report} fail={fail}/>
          </li>)}
        </ul> : null}
      </CorpCard>
    </>}
  </>;
}

function ListGlyph() { return <ChecklistRing checked={0} total={0} done={false} late={false}/>; }

type RowProps = {t: ChecklistsCopy; lang: PortalLang; authority: string; open: boolean; onToggle: () => void; report: (o: Outcome) => void; fail: (p: ChecklistProblem) => Outcome};

/** A team member's day: the row opens in place to the items and Skip today or Reopen, each asked first. */
function TaskRow({task, person, doneBy, place, t, lang, timeZone, now, authority, open, onToggle, report, fail}: RowProps & {task: StaffTask; person?: Person; doneBy?: Person; place?: string; timeZone: string; now: Date}) {
  const id = useId(), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState<Outcome | null>(null);
  const trigger = useRef<HTMLButtonElement>(null), back = () => requestAnimationFrame(() => trigger.current?.focus());
  const checked = task.checklist.filter(i => task.checkedItemIds.includes(i.id)).length;
  const state = checklistState(task, checked, timeZone, lang, now), chip = stateChip(state, t);
  const who = person ? personName(person) : t.someone, first = person?.firstName || t.they;
  const closed = task.status === 'COMPLETED' || task.status === 'CANCELLED';
  async function act() {
    setBusy(true); setProblem(null);
    const result = await run({kind: closed ? 'REOPEN' : 'CANCEL', operationId: crypto.randomUUID(), authority, taskId: task.id, expectedRevision: task.revision});
    setBusy(false); setAsking(false);
    if (result.ok) report({tone: 'green', text: closed ? t.reopened(first) : t.skippedDone});
    else { setProblem(fail(result.problem)); back(); if (result.problem === 'changed') report(fail(result.problem)); }
  }
  const completer = task.status === 'COMPLETED' && task.completedAt
    ? doneBy ? t.doneAtBy(clockAt(task.completedAt, timeZone, lang), doneBy.firstName) : t.doneAt(clockAt(task.completedAt, timeZone, lang)) : null;
  return <div className="ck-item" data-open={open || undefined}>
    <button type="button" className="c-row ck-row" aria-expanded={open} aria-controls={`${id}-panel`} onClick={onToggle}>
      <ChecklistRing checked={checked} total={task.checklist.length} done={task.status === 'COMPLETED'} late={state.kind === 'late'}/>
      <span className="c-row__main"><span className="c-row__title">{task.title}</span>
        <span className="c-row__detail"><span>{[who, t.dueBy(clockAt(task.dueAt, timeZone, lang))].join(' · ')}</span></span></span>
      <span className="ck-row__end"><StateChip text={chip.text} tone={chip.tone} state={state}/><CaretDownIcon className="ck-caret" weight="bold" aria-hidden="true"/></span>
    </button>
    {open ? <div className="ck-panel" id={`${id}-panel`}>
      <p className="ck-facts">{[place, t.checked(checked, task.checklist.length), completer].filter(Boolean).join(' · ')}</p>
      {task.description ? <p className="ck-note">{task.description}</p> : null}
      {!task.assigneeActive ? <p className="ck-warn"><WarningCircleIcon weight="fill" aria-hidden="true"/>{t.inactive}</p> : null}
      <ul className="ck-items" aria-label={t.itemsLabel}>
        {task.checklist.map(item => { const on = task.checkedItemIds.includes(item.id);
          return <li key={item.id} className="ck-items__row"><CheckBox checked={on} locked/><span>{item.label}</span><span className="b-sr">{on ? t.checkedState : t.notChecked}</span></li>; })}
      </ul>
      {problem ? <ResultLine tone={problem.tone}>{problem.text}</ResultLine> : null}
      {asking ? <div className="ck-ask" role="group" aria-labelledby={`${id}-ask`} onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); setAsking(false); back(); } }}>
        <p className="ck-ask__t" id={`${id}-ask`}>{closed ? t.reopenAsk : t.skipAsk}</p>
        <p className="ck-ask__s">{closed ? t.reopenLine(first) : t.skipLine(first)}</p>
        <div className="ck-actions">
          <button type="button" className={closed ? 'c-btn' : 'c-btn c-btn--danger'} disabled={busy} aria-busy={busy || undefined} onClick={act} autoFocus>
            <BBusyLabel busy={busy} busyLabel={t.saving}>{closed ? t.reopen : t.skipToday}</BBusyLabel></button>
          <button type="button" className="c-btn c-btn--secondary" disabled={busy} onClick={() => { setAsking(false); back(); }}>{t.keep}</button>
        </div>
      </div> : <div className="ck-actions"><button ref={trigger} type="button" className={closed ? 'c-btn c-btn--secondary' : 'c-btn c-btn--secondary ck-danger'} onClick={() => setAsking(true)}>{closed ? t.reopen : t.skipToday}</button></div>}
    </div> : null}
  </div>;
}

/** One checklist: who, where, when, its items; Stop this checklist, asked first. */
function TemplateRow({template, person, place, t, lang, authority, open, onToggle, report, fail, onEdit}: RowProps & {onEdit: () => void; template: TaskTemplate; person?: Person; place?: string}) {
  const id = useId(), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState<Outcome | null>(null);
  const trigger = useRef<HTMLButtonElement>(null), back = () => requestAnimationFrame(() => trigger.current?.focus());
  const d = template.draft;
  async function stop() {
    setBusy(true); setProblem(null);
    const result = await run({kind: 'ARCHIVE_TEMPLATE', operationId: crypto.randomUUID(), authority, templateId: template.id, expectedRevision: template.revision});
    setBusy(false); setAsking(false);
    if (result.ok) report({tone: 'green', text: t.stopped}); else { setProblem(fail(result.problem)); back(); if (result.problem === 'changed') report(fail(result.problem)); }
  }
  return <div className="ck-item" data-open={open || undefined}>
    <button type="button" className="c-row ck-row" aria-expanded={open} aria-controls={`${id}-panel`} onClick={onToggle}>
      <ListGlyph/>
      <span className="c-row__main"><span className="c-row__title">{d.title}</span>
        <span className="c-row__detail"><span>{[repeats(d.schedule, t, lang), t.by(clockOf(d.schedule.dueTime, lang)), person ? personName(person) : null].filter(Boolean).join(' · ')}</span></span></span>
      <span className="ck-row__end"><CaretDownIcon className="ck-caret" weight="bold" aria-hidden="true"/></span>
    </button>
    {open ? <div className="ck-panel" id={`${id}-panel`}>
      <p className="ck-facts">{[place, t.items(d.checklist.length)].filter(Boolean).join(' · ')}</p>
      {d.description ? <p className="ck-note">{d.description}</p> : null}
      <ol className="ck-items ck-items--numbered">{d.checklist.map(item => <li key={item.id} className="ck-items__row"><span>{item.label}</span></li>)}</ol>
      {problem ? <ResultLine tone={problem.tone}>{problem.text}</ResultLine> : null}
      {asking ? <div className="ck-ask" role="group" aria-labelledby={`${id}-ask`} onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); setAsking(false); back(); } }}>
        <p className="ck-ask__t" id={`${id}-ask`}>{t.stopAsk}</p><p className="ck-ask__s">{t.stopLine}</p>
        <div className="ck-actions">
          <button type="button" className="c-btn c-btn--danger" disabled={busy} aria-busy={busy || undefined} onClick={stop} autoFocus><BBusyLabel busy={busy} busyLabel={t.saving}>{t.stopConfirm}</BBusyLabel></button>
          <button type="button" className="c-btn c-btn--secondary" disabled={busy} onClick={() => { setAsking(false); back(); }}>{t.keep}</button>
        </div>
      </div> : <div className="ck-actions"><button type="button" className="c-btn c-btn--secondary" onClick={onEdit}>{t.edit}</button><button ref={trigger} type="button" className="c-btn c-btn--secondary ck-danger" onClick={() => setAsking(true)}>{t.stop}</button></div>}
    </div> : null}
  </div>;
}

type Item = {id: string; label: string};
const blankItem = (): Item => ({id: crypto.randomUUID(), label: ''});

/** New checklist: a starter fills the name, time and four items; Location and Who does it keep to the people who work
 * there; Every day, Some days (Monday first) or Once; items in order. Field errors show after the first Create. */
function Editor({template, t, lang, places, people, today, authority, onDone, onCancel}: {template: TaskTemplate | null; t: ChecklistsCopy; lang: PortalLang; places: Place[]; people: Person[]; today: string; authority: string; onDone: (o: Outcome) => void; onCancel: () => void}) {
  const id = useId();
  const initial=template?.draft;
  const [title, setTitle] = useState(initial?.title ?? ''), [placeId, setPlaceId] = useState(initial?.locationId ?? (places.length === 1 ? places[0].id : '')), [personId, setPersonId] = useState(initial?.assigneeId ?? '');
  const [frequency, setFrequency] = useState<'DAILY' | 'WEEKLY' | 'ONCE'>(initial?.schedule.frequency ?? 'DAILY'), [weekdays, setWeekdays] = useState<number[]>(initial?.schedule.weekdays ?? []);
  const [startDate, setStartDate] = useState(initial?.schedule.startDate ?? today), [dueTime, setDueTime] = useState(initial?.schedule.dueTime ?? '09:00');
  const [reminder,setReminder]=useState<number|null>(initial ? initial.reminderMinutesBefore : 60);
  const [items, setItems] = useState<Item[]>(initial?.checklist ?? [blankItem()]), [note, setNote] = useState(initial?.description ?? '');
  const [showErrors, setShowErrors] = useState(false), [phase, setPhase] = useState<'idle' | 'saving' | 'planning'>('idle'), [problem, setProblem] = useState<Outcome | null>(null);
  const ids = useRef<{template: string | null; command?: StaffTaskCommand}>({template: template?.id ?? null});
  const [unconfirmed,setUnconfirmed]=useState(false);
  const here = placeId ? people.filter(p => worksAt(p, placeId)) : [];
  const starter = (kind: 'opening' | 'closing') => {
    const names = [t.opening, t.closing], labels = t.starters[kind];
    if (!title || names.includes(title)) { setTitle(kind === 'opening' ? t.opening : t.closing); setDueTime(kind === 'opening' ? '09:00' : '21:00'); }
    if (!items.some(i => i.label) || [t.starters.opening, t.starters.closing].some(s => s.join('|') === items.map(i => i.label).join('|'))) setItems(labels.map(label => ({id: crypto.randomUUID(), label})));
  };
  const draft: TaskDraft = {title: clean(title), description: clean(note, true), locationId: placeId, assigneeId: personId,
    checklist: items.map(i => ({id: i.id, label: clean(i.label)})).filter(i => i.label),
    schedule: {frequency, startDate, endDate: initial?.schedule.endDate ?? null, weekdays: frequency === 'WEEKLY' ? [...weekdays].sort((a, b) => a - b) : [], dueTime}, reminderMinutesBefore: reminder};
  const problems = draftProblems(draft);
  const err = (p: DraftProblem) => showErrors && problems.includes(p);
  const errLine = (p: DraftProblem, text: string) => err(p) ? <p className="c-field__error" id={`${id}-${p}-error`} role="alert"><WarningCircleIcon weight="fill" aria-hidden="true"/>{text}</p> : null;
  const invalid = (p: DraftProblem) => err(p) ? {'aria-invalid': true as const, 'aria-describedby': `${id}-${p}-error`} : {};
  const move = (i: number, by: number) => setItems(list => { const next = [...list]; const [x] = next.splice(i, 1); next.splice(i + by, 0, x); return next; });

  async function save(event: FormEvent) {
    event.preventDefault(); if (phase !== 'idle') return;
    if (problems.length) { setShowErrors(true); requestAnimationFrame(() => document.querySelector<HTMLElement>(`#${CSS.escape(id)}-form [aria-invalid="true"]`)?.focus()); return; }
    setProblem(null); setPhase('saving');
    // The checklist's ID is kept until the server answers, so saving again after a lost answer saves it once.
    ids.current.template ??= crypto.randomUUID();
    const templateId = ids.current.template;
    ids.current.command ??= template ? {kind:'REVISE_TEMPLATE',operationId:crypto.randomUUID(),authority,templateId,expectedRevision:template.revision,draft} : {kind:'CREATE_TEMPLATE',operationId:crypto.randomUUID(),authority,templateId,draft};
    const created = await run(ids.current.command);
    if (!created.ok) {
      if(template && created.problem==='changed'){onDone({tone:'amber',text:problemText(created.problem,t,true)});return;}
      const uncertain=created.problem === 'unconfirmed' || created.problem === 'offline';
      setUnconfirmed(uncertain);
      if (!uncertain) ids.current.command = undefined;
      setPhase('idle'); setProblem({tone: problemTone(created.problem), text: problemText(created.problem, t, true)}); return;
    }
    setUnconfirmed(false);
    if(template){onDone({tone:'green',text:t.updated});return;}
    setPhase('planning');
    let revision = created.revision;
    for (let round = 0; round < 3; round++) {
      const synced = await run({kind: 'SYNC_TEMPLATE', operationId: crypto.randomUUID(), authority, templateId, expectedRevision: revision});
      if (!synced.ok) break;
      revision = synced.revision;
      if (!synced.more) break;
    }
    ids.current.template = null; setPhase('idle');
    const who = people.find(p => p.id === personId)?.firstName;
    onDone({tone: 'green', text: who ? t.createdFor(who) : t.created});
  }
  const busy = phase !== 'idle';
  return <form id={`${id}-form`} className="ck-editor" noValidate onSubmit={save} aria-busy={busy || undefined} aria-label={template ? t.edit : t.newChecklist}>
    <fieldset className="ck-editor__fields" disabled={busy || unconfirmed}>
      <legend className="ck-editor__title">{template ? t.edit : t.newChecklist}</legend>
      {template ? <p className="ck-hint">{t.editLine}</p> : null}
      <div className="ck-starters" role="group" aria-label={t.startFrom}><span className="ck-label">{t.startFrom}</span>
        <button type="button" className="ck-chip" onClick={() => starter('opening')}>{t.opening}</button>
        <button type="button" className="ck-chip" onClick={() => starter('closing')}>{t.closing}</button></div>
      <div className="c-field"><label className="c-field__label" htmlFor={`${id}-name`}>{t.name}</label>
        <input className="c-in" id={`${id}-name`} autoFocus={!!template} value={title} maxLength={120} placeholder={t.namePrompt} autoComplete="off" onChange={e => setTitle(e.target.value)} {...invalid('title')}/>{errLine('title', t.errors.title)}</div>
      <div className="ck-pair">
        <div className="c-field"><label className="c-field__label" htmlFor={`${id}-place`}>{t.location}</label>
          <select className="c-in" id={`${id}-place`} value={placeId} onChange={e => { setPlaceId(e.target.value); if (!people.some(p => p.id === personId && worksAt(p, e.target.value))) setPersonId(''); }} {...invalid('place')}>
            <option value="" disabled>{t.chooseLocation}</option>{places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{errLine('place', t.errors.place)}</div>
        <div className="c-field"><label className="c-field__label" htmlFor={`${id}-person`}>{t.whoDoesIt}</label>
          <select className="c-in" id={`${id}-person`} value={personId} disabled={!here.length} onChange={e => setPersonId(e.target.value)} {...(placeId ? invalid('person') : {})}>
            <option value="" disabled>{!placeId ? t.chooseLocationFirst : here.length ? t.choosePerson : t.noOneHere}</option>
            {here.map(p => <option key={p.id} value={p.id}>{personName(p)}</option>)}</select>{err('place') ? null : errLine('person', t.errors.person)}</div>
      </div>
      <p className="ck-hint">{t.scheduleNote}</p>
      <div className="c-field"><span className="c-field__label" id={`${id}-repeat`}>{t.repeat}</span>
        <div className="c-seg ck-seg" role="group" aria-labelledby={`${id}-repeat`}>
          {(['DAILY', 'WEEKLY', 'ONCE'] as const).map(f => <button key={f} type="button" aria-pressed={frequency === f} onClick={() => setFrequency(f)}>{f === 'DAILY' ? t.everyDay : f === 'WEEKLY' ? t.someDays : t.onceChoice}</button>)}
        </div></div>
      {frequency === 'WEEKLY' ? <div className="c-field"><div className="ck-days" role="group" aria-label={t.someDays} {...(err('weekdays') ? {'aria-describedby': `${id}-weekdays-error`} : {})}>
        {[1, 2, 3, 4, 5, 6, 0].map(d => <button key={d} type="button" className="ck-chip ck-day" aria-pressed={weekdays.includes(d)} aria-label={longDay(d, lang)}
          onClick={() => setWeekdays(w => w.includes(d) ? w.filter(x => x !== d) : [...w, d])}>{shortDay(d, lang)}</button>)}
      </div>{errLine('weekdays', t.errors.weekdays)}</div> : null}
      <div className="ck-pair">
        <div className="c-field"><label className="c-field__label" htmlFor={`${id}-start`}>{frequency === 'ONCE' ? t.day : t.starts}</label>
          <input className="c-in" id={`${id}-start`} type="date" min={initial?.schedule.startDate ?? today} max={addDays(today, 365)} value={startDate} onChange={e => setStartDate(e.target.value || today)}/></div>
        <div className="c-field"><label className="c-field__label" htmlFor={`${id}-due`}>{t.dueTime}</label>
          <input className="c-in" id={`${id}-due`} type="time" step={300} value={dueTime} onChange={e => setDueTime(e.target.value || '09:00')}/></div>
      </div>
      <div className="c-field"><div className="ck-items-head"><span className="c-field__label" id={`${id}-items`}>{t.itemsLabel}</span><span className="ck-count">{t.itemCount(draft.checklist.length)}</span></div>
        <ol className="ck-edit-items" aria-labelledby={`${id}-items`}>
          {items.map((item, i) => <li key={item.id} className="ck-edit-item">
            <span className="ck-edit-item__n" aria-hidden="true">{i + 1}</span>
            <input className="c-in" aria-label={t.item(i + 1)} value={item.label} maxLength={120} autoComplete="off" placeholder={t.item(i + 1)}
              onChange={e => setItems(list => list.map(x => x.id === item.id ? {...x, label: e.target.value} : x))}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (i === items.length - 1 && items.length < 30) { const n = blankItem(); setItems(l => [...l, n]); requestAnimationFrame(() => document.getElementById(`${id}-item-${n.id}`)?.focus()); } else (e.currentTarget.closest('li')?.nextElementSibling?.querySelector('input') as HTMLInputElement | null)?.focus(); } }}
              id={`${id}-item-${item.id}`} {...(i === 0 ? invalid('items') : {})}/>
            <span className="ck-edit-item__tools">
              <button type="button" className="ck-tool" aria-label={t.moveUp(i + 1)} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUpIcon weight="bold" aria-hidden="true"/></button>
              <button type="button" className="ck-tool" aria-label={t.moveDown(i + 1)} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDownIcon weight="bold" aria-hidden="true"/></button>
              <button type="button" className="ck-tool" aria-label={t.removeItem(i + 1)} disabled={items.length === 1 && !item.label} onClick={() => setItems(l => l.length === 1 ? [blankItem()] : l.filter(x => x.id !== item.id))}><MinusIcon weight="bold" aria-hidden="true"/></button>
            </span>
          </li>)}
        </ol>
        {items.length < 30 ? <button type="button" className="ck-add" onClick={() => { const n = blankItem(); setItems(l => [...l, n]); requestAnimationFrame(() => document.getElementById(`${id}-item-${n.id}`)?.focus()); }}><PlusIcon weight="bold" aria-hidden="true"/>{t.addItem}</button> : null}
        {errLine('items', t.errors.items)}{errLine('itemTooLong', t.errors.itemTooLong)}</div>
      <div className="c-field"><label className="c-field__label" htmlFor={`${id}-reminder`}>{t.reminder}</label>
        <select className="c-in" id={`${id}-reminder`} value={reminder ?? ''} onChange={e=>setReminder(e.target.value===''?null:Number(e.target.value))}>
          <option value="">{t.noReminder}</option>{[15,30,60].map(minutes=><option value={minutes} key={minutes}>{t.reminderBefore(minutes)}</option>)}
        </select></div>
      <div className="c-field"><label className="c-field__label" htmlFor={`${id}-note`}>{t.note} <span className="ck-opt">{t.optional}</span></label>
        <textarea className="c-in" id={`${id}-note`} rows={3} maxLength={2000} value={note} placeholder={t.notePrompt} onChange={e => setNote(e.target.value)} {...invalid('note')}/>{errLine('note', t.errors.note)}</div>
    </fieldset>
    {problem ? <ResultLine tone={problem.tone}>{problem.text}</ResultLine> : null}
    <div className="ck-actions">
      <button className="c-btn" type="submit" disabled={busy} aria-busy={busy || undefined}><BBusyLabel busy={busy} busyLabel={phase === 'planning' ? t.planning : t.saving}>{template ? t.save : t.create}</BBusyLabel></button>
      <button className="c-btn c-btn--secondary" type="button" disabled={busy} onClick={onCancel}>{t.cancel}</button>
    </div>
  </form>;
}
