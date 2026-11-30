'use client';

import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown';
import { useId, useRef, useState, type FormEvent } from 'react';
import { CorpBody, CorpButton, CorpButtonLink, CorpCard } from '@/components/corp/corp';
import { formatTime, formatTimeRange } from '@/lib/date-utils';
import { coverDraftShiftUrl } from '@/lib/scheduling/coverage-repair';
import { withRosterReturn } from '@/lib/scheduling/roster-return';
import { MAX_PLAN_ROWS, PLAN_DAYS, parseWeeklyShiftPlan, previewWeeklyShiftPlan, type PlanAssignment, type ShiftPlanRow } from '@/lib/scheduling/weekly-shift-plan';
import { times, type ScheduleLang } from '../schedule-copy';
import { shiftTimesCopy } from '../shift-times/shift-times-copy';
import { daysText, timeChoices } from '../shift-times/shift-times-model';
import { saveWeekPlanAction } from './actions';
import { weeklyPlanCopy } from './copy';

type Place = { id: string; name: string; revision: number; rows: ShiftPlanRow[]; assignments: PlanAssignment[] };
type EditorRow = ShiftPlanRow & { key: number };
type Edited = { id: string; revision: number; rows: EditorRow[]; dirty: boolean };
const weekdays = [1, 2, 3, 4, 5];
const weekend = [6, 0];
const ids = (rows: ShiftPlanRow[], start = 0) => rows.map((row, index) => ({ ...row, key: start + index }));
const blank = (days = weekdays): ShiftPlanRow => ({ startTime: '08:00', endTime: '16:00', days, people: 1, positionId: null });
const startTimes = timeChoices();
const endTimes = startTimes;
const dateLocale = { en: 'en-US', es: 'es-PR' };

function timeOptions(value: string, allowed: string[], lang: ScheduleLang) {
  return [...new Set([...allowed, value])].sort().map(time => <option key={time} value={time}>{times(formatTime(time), lang)}</option>);
}

function RowFields({ row, lang, positions, onChange, onRemove, onSplit }: {
  row: EditorRow; lang: ScheduleLang; positions: { id: string; name: string }[];
  onChange: (patch: Partial<ShiftPlanRow>) => void; onRemove: () => void; onSplit?: (day: number) => void;
}) {
  const t = weeklyPlanCopy[lang];
  const days = shiftTimesCopy[lang];
  const id = useId();
  return <div className="wp__row">
    <fieldset className="wp__days">
      <legend>{t.days}</legend>
      <div className="wp__presets">
        <CorpButton type="button" kind="secondary" onClick={() => onChange({ days: weekdays })}>{t.weekdays}</CorpButton>
        <CorpButton type="button" kind="secondary" onClick={() => onChange({ days: weekend })}>{t.weekend}</CorpButton>
      </div>
      <div className="wp__day-options">
        {PLAN_DAYS.map(day => <label key={day} className="wp__check">
          <input type="checkbox" checked={row.days.includes(day)} aria-label={days.dayLong[day]}
            onChange={event => onChange({ days: event.currentTarget.checked ? [...row.days, day] : row.days.filter(value => value !== day) })} />
          <span>{days.dayShort[day]}</span>
        </label>)}
      </div>
    </fieldset>
    <div className="wp__fields">
      <div className="wp__field"><label htmlFor={id + "-start"}>{t.start}</label><select id={id + "-start"} autoComplete="off" className="c-field__input" value={row.startTime}
        onChange={event => onChange({ startTime: event.currentTarget.value })}>{timeOptions(row.startTime, startTimes, lang)}</select></div>
      <div className="wp__field"><label htmlFor={id + "-end"}>{t.end}</label><select id={id + "-end"} autoComplete="off" className="c-field__input" value={row.endTime}
        onChange={event => onChange({ endTime: event.currentTarget.value })}>{timeOptions(row.endTime, row.startTime === '00:00'
          ? [...endTimes.filter(time => time !== '00:00'), '24:00'] : endTimes, lang)}</select></div>
      <div className="wp__field"><label htmlFor={id + "-people"}>{t.people}</label><input id={id + "-people"} autoComplete="off" className="c-field__input" type="number" inputMode="numeric" min={1} max={100} step={1}
        value={Number.isNaN(row.people) ? '' : row.people} onChange={event => onChange({ people: event.currentTarget.valueAsNumber })} /></div>
      {!!(positions.length || row.positionId) && <div className="wp__field"><label htmlFor={id + "-position"}>{t.position}</label><select id={id + "-position"} autoComplete="off" className="c-field__input" value={row.positionId ?? ''}
        onChange={event => onChange({ positionId: event.currentTarget.value || null })}>
        <option value="">{t.anyPosition}</option>
        {row.positionId && !positions.some(p => p.id === row.positionId) && <option value={row.positionId}>{t.inactivePosition}</option>}
        {positions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></div>}
    </div>
    <div className="wp__actions">
      {onSplit && row.days.length > 1 && <details className="wp__day-override">
        <summary>{t.changeDay}<CaretDownIcon size={16} weight="bold" aria-hidden="true" /></summary>
        <div className="wp__day-options">
          {PLAN_DAYS.filter(day => row.days.includes(day)).map(day => <CorpButton key={day} kind="secondary" onClick={() => onSplit(day)}>{days.dayLong[day]}</CorpButton>)}
        </div>
      </details>}
      <CorpButton type="button" kind="secondary" onClick={onRemove}>{t.remove}</CorpButton>
    </div>
  </div>;
}

export function WeekPlanEditor({ weekStart, locationId, lang, locations, positions, backHref }: {
  weekStart: string; locationId?: string; lang: ScheduleLang; locations: Place[];
  positions: { id: string; name: string }[]; backHref: string;
}) {
  const t = weeklyPlanCopy[lang];
  const editorId = useId();
  const [active, choose] = useState(locationId ?? locations[0].id);
  const [drafts, setDrafts] = useState(() => locations.map(place => ({
    id: place.id, revision: place.revision, rows: ids(place.rows.length || place.revision ? place.rows : [blank()]), dirty: false,
  })));
  const initialSaved = locations.filter(place => place.revision > 0 && (!locationId || locationId === place.id));
  const [mode, setMode] = useState<'edit' | 'preview' | 'saved'>(initialSaved.length ? 'saved' : 'edit');
  const [justSaved, setJustSaved] = useState(false);
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const [error, setError] = useState<null | 'invalid' | 'access' | 'changed' | 'failed'>(null);
  const [copying, setCopying] = useState(false);
  const [targets, setTargets] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [reviewIds, setReviewIds] = useState(initialSaved.map(place => place.id));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const nextRow = useRef(1000);
  const heading = useRef<HTMLHeadingElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const current = drafts.find(place => place.id === active) ?? drafts[0];
  const placeName = (id: string) => locations.find(place => place.id === id)!.name;

  const change = (rows: EditorRow[]) => {
    setDrafts(all => all.map(place => place.id === active ? { ...place, rows, dirty: true } : place));
    setError(null);
    setCopied(false);
  };
  const focusRow = (key: number) => {
    setEditingRow(key);
    requestAnimationFrame(() => document.getElementById(editorId + '-row-' + key)?.querySelector<HTMLElement>('select')?.focus());
  };

  const addRow = (days?: number[]) => {
    const key = nextRow.current++;
    change([...current.rows, { ...blank(days), key }]);
    focusRow(key);
  };

  const splitDay = (row: EditorRow, day: number) => {
    const key = nextRow.current++;
    change(current.rows.flatMap(item => item.key === row.key ? [
      { ...row, days: row.days.filter(selected => selected !== day) },
      { ...row, days: [day], key },
    ] : [item]));
    focusRow(key);
  };

  const command = (selection: Edited[]) => parseWeeklyShiftPlan({ weekStart, locations: selection.map(place => ({
    locationId: place.id, expectedRevision: place.revision, rows: place.rows,
  })) });
  const preview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const selected = drafts.filter(place => place.dirty || place.id === active);
    if (!command(selected)) {
      choose(selected.find(place => !command([place]))?.id ?? active);
      setEditingRow(null);
      setError('invalid');
      return;
    }
    setReviewIds(selected.map(place => place.id));
    setError(null);
    setMode('preview');
    requestAnimationFrame(() => heading.current?.focus());
  };

  const applyCopy = () => {
    if (!command([current])) {
      setError('invalid');
      return;
    }
    setDrafts(all => all.map(place => targets.includes(place.id) || place.id === active ? { ...place, rows: current.rows, dirty: true } : place));
    setTargets([]);
    setCopying(false);
    setCopied(true);
    requestAnimationFrame(() => copyButton.current?.focus());
  };

  const save = async () => {
    if (saving.current) return;
    const input = command(drafts.filter(place => reviewIds.includes(place.id)));
    if (!input) { setError('invalid'); return; }
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await saveWeekPlanAction(input);
      if (result.status !== 'saved') { setError(result.status); return; }
      setDrafts(all => all.map(place => Object.hasOwn(result.revisions, place.id)
        ? { ...place, revision: result.revisions[place.id], dirty: false } : place));
      setJustSaved(true);
      setMode('saved');
      requestAnimationFrame(() => heading.current?.focus());
    } catch {
      setError('failed');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const edit = () => {
    setError(null);
    setMode('edit');
    requestAnimationFrame(() => previewButton.current?.focus());
  };

  const formatter = new Intl.DateTimeFormat(dateLocale[lang], { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (mode !== 'edit') return <div className="wp__flow">
    <CorpCard as="div">
      <CorpBody>
        <div className="wp__review-head">
          <h2 ref={heading} tabIndex={-1}>{mode === 'saved' ? (justSaved ? t.saved : t.view) : t.preview}</h2>
          {error && <p role="alert" className="wp__error">{t[error]}</p>}
          <div className="wp__actions">
            {mode === 'preview' && error !== 'changed' && error !== 'access' && <CorpButton type="button" disabled={busy} onClick={save}>{busy ? t.saving : t.save}</CorpButton>}
            {error === 'changed' && <CorpButton type="button" onClick={() => window.location.reload()}>{t.reload}</CorpButton>}
            {(error === 'access' || mode === 'saved') && <CorpButtonLink href={backHref}>{t.back}</CorpButtonLink>}
            {error !== 'access' && <CorpButton type="button" kind="secondary" disabled={busy} onClick={edit}>{t.edit}</CorpButton>}
          </div>
          {mode === 'saved' && <p role="status" className="wp__hint">{t.private}</p>}
        </div>
      </CorpBody>
    </CorpCard>
    {drafts.filter(place => reviewIds.includes(place.id)).map(place => {
      const shifts = previewWeeklyShiftPlan(weekStart, place.rows, locations.find(location => location.id === place.id)!.assignments);
      return <CorpCard key={place.id} label={placeName(place.id)}>
        <CorpBody>
          <p className="wp__summary">{t.planned(shifts.open, shifts.assigned)}</p>
          {shifts.otherShifts > 0 && <p>{t.other(shifts.otherShifts)}</p>}
          {!place.rows.length && <p>{t.emptyPreview}</p>}
          {shifts.days.filter(day => day.slots.length).map(day => (
            <details key={day.date} className="wp__preview-day">
              <summary>
                <div>
                  <strong>{formatter.format(new Date(day.date + 'T12:00:00Z'))}</strong>
                  <span>{t.planned(day.slots.reduce((count, slot) => count + slot.open, 0),
                    day.slots.reduce((count, slot) => count + slot.assigned, 0))}</span>
                </div>
                <CaretDownIcon size={16} weight="bold" aria-hidden="true" />
              </summary>
              <ul>
                {day.slots.map(slot => <li key={JSON.stringify([slot.startTime, slot.endTime, slot.positionId])}>
                  <div>
                    <strong>{t.timeWithPosition(positions.find(position => position.id === slot.positionId)?.name,
                      times(formatTimeRange(slot.startTime, slot.endTime), lang))}</strong>
                    <span>{t.planned(slot.open, slot.assigned)}{slot.overnight ? ` · ${t.nextDay}` : ''}</span>
                  </div>
                  {mode === 'saved' && slot.open > 0 && <CorpButtonLink kind="secondary" href={withRosterReturn(coverDraftShiftUrl({
                    ...slot, weekStart, date: day.date, locationId: place.id, positionId: slot.positionId ?? undefined,
                  }, false), backHref)}>{t.assign}</CorpButtonLink>}
                </li>)}
              </ul>
            </details>
          ))}
        </CorpBody>
      </CorpCard>;
    })}
  </div>;

  return <form onSubmit={preview} className="wp__flow">
    <CorpCard>
      <CorpBody>
        <div className="wp__flow">
          {locations.length > 1 ? <div className="wp__location"><label htmlFor={editorId + '-location'}>{t.location}</label>
            <select className="c-field__input" id={editorId + '-location'} value={active}
              onChange={event => { choose(event.currentTarget.value); setEditingRow(null); setCopying(false); setTargets([]); setCopied(false); setError(null); }}>
              {locations.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
            </select>
          </div> : <h2>{placeName(active)}</h2>}
          {!current.rows.length && <p>{t.empty}</p>}
          {current.rows.map(row => {
            const expanded = current.rows.length === 1 || editingRow === row.key;
            const panel = editorId + '-row-' + row.key;
            const hours = times(formatTimeRange(row.startTime, row.endTime), lang);
            const selectedDays = daysText(row.days, shiftTimesCopy[lang].dayShort);
            return <section key={row.key} className="wp__shift">
              {current.rows.length > 1 && <button className="c-btn c-btn--secondary wp__shift-toggle" type="button"
                aria-expanded={expanded} aria-controls={panel} aria-label={`${hours} ${selectedDays} · ${expanded ? t.hideHours : t.edit}`} onClick={() => setEditingRow(expanded ? null : row.key)}>
                <strong>{hours}</strong>
                <span>{selectedDays}</span>
                <CaretDownIcon size={16} weight="bold" aria-hidden="true" />
              </button>}
              <div id={panel} hidden={!expanded}>{expanded && <RowFields row={row} lang={lang} positions={positions}
                onChange={patch => change(current.rows.map(item => item.key === row.key ? { ...item, ...patch } : item))}
                onSplit={current.rows.length < MAX_PLAN_ROWS ? day => splitDay(row, day) : undefined}
                onRemove={() => {
                  change(current.rows.filter(item => item.key !== row.key));
                  requestAnimationFrame(() => previewButton.current?.focus());
                }} />}</div>
            </section>;
          })}
          <div className="wp__actions">
            {current.rows.length < MAX_PLAN_ROWS && <CorpButton type="button" kind="secondary"
              onClick={() => addRow()}>{t.add}</CorpButton>}
            {current.rows.length > 0 && current.rows.length < MAX_PLAN_ROWS && !current.rows.some(row => row.days.some(day => weekend.includes(day))) &&
              <CorpButton type="button" kind="secondary" onClick={() => addRow(weekend)}>{t.weekendHours}</CorpButton>}
            {locations.length > 1 && current.rows.length > 0 && <button ref={copyButton} className="c-btn c-btn--secondary"
              type="button" aria-expanded={copying} aria-controls={editorId + '-copy'}
              onClick={() => { setCopying(!copying); setTargets([]); setCopied(false); }}>{t.copy}</button>}
          </div>
          {copying && <fieldset id={editorId + '-copy'} className="wp__copy">
            <legend>{t.location}</legend>
            <p>{t.copyHint}</p>
            {drafts.filter(place => place.id !== active).map(place => (
              <label className="wp__copy-target" key={place.id}>
                <input type="checkbox" checked={targets.includes(place.id)} onChange={event => setTargets(event.currentTarget.checked
                  ? [...targets, place.id] : targets.filter(value => place.id !== value))} />
                <span>{place.revision || place.dirty || locations.find(location => location.id === place.id)?.rows.length
                  ? t.replace(placeName(place.id)) : placeName(place.id)}</span>
              </label>
            ))}
            <CorpButton type="button" kind="secondary" disabled={!targets.length} onClick={applyCopy}>{t.copyApply}</CorpButton>
          </fieldset>}
          {copied && <p role="status" className="wp__hint">{t.copied}</p>}
        </div>
      </CorpBody>
    </CorpCard>
    {error && <p role="alert" className="wp__error">{t[error]}</p>}
    <button ref={previewButton} type="submit" className="c-btn">{t.preview}</button>
  </form>;
}
