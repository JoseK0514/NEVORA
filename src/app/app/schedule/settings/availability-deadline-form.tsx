"use client";

import { useRef, useState } from "react";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { CalendarDatePicker } from "@/components/employment-date-picker";
import { ActionForm, InlineConfigForm } from "@/components/wave-b-forms";
import { isValidIsoDate } from "@/lib/date-utils";
import { zoneAbbreviation } from "@/lib/time-zone-label";
import { localDateTimeToInstant } from "@/lib/business-time";
import { saveAvailabilityDeadlineInlineAction, setAvailabilityDeadlineAction } from "../actions";
import { scheduleWords, type ScheduleLang } from "../schedule-copy";

export function AvailabilityDeadlineForm({ week, initial, timeZone, lang, rosterReturn, availabilityReturn }: {
  week: string; initial: string; timeZone: string; lang: ScheduleLang; rosterReturn?: string; availabilityReturn?: string;
}) {
  const t = scheduleWords(lang).rules;
  const [initialDay, initialTime] = initial.split("T");
  const [day, setDay] = useState(isValidIsoDate(initialDay) ? initialDay : "");
  const [time, setTime] = useState(initialTime ?? "");
  const dateInput = useRef<HTMLInputElement>(null);
  const [calendarKey, setCalendarKey] = useState(0);
  const local = day ? `${day}T${time}` : "";
  let zone = timeZone;
  try {
    zone = zoneAbbreviation(timeZone, new Date(localDateTimeToInstant(`${day || week}T${time || "12:00"}`, timeZone)));
  } catch { /* A repeated or skipped local time has no single abbreviation. The server explains it on submit. */ }
  function clear() {
    setDay("");
    setTime("");
    setCalendarKey(key => key + 1);
    requestAnimationFrame(() => document.getElementById("deadline-date-button")?.focus());
  }
  const clearButton = (pending = false) => day ? <button className="c-link deadline-clear" type="button" disabled={pending} onClick={clear}>{t.clearDeadline}</button> : null;
  const fields = <>
    <input type="hidden" name="language" value={lang} />
    {rosterReturn ? <input type="hidden" name="rosterReturn" value={rosterReturn} /> : null}
    <input type="hidden" name="returnTo" value={availabilityReturn ? "/app/availability" : "/app/schedule/settings"} />
    {availabilityReturn ? <input type="hidden" name="availabilityReturn" value={availabilityReturn} /> : null}
    <input type="hidden" name="weekStart" value={week} />
    <input type="hidden" name="availabilityDeadline" value={local} />
    <div className="deadline-fields">
      <div className="c-field"><label className="c-field__label" id="deadline-date-label" htmlFor="deadline-date-button">{t.deadlineDate}</label>
        <CalendarDatePicker key={calendarKey} id="deadline-date" label={t.deadlineDate} name="deadlineDay" inputRef={dateInput}
          initial={day} openDate={week} onPick={next => { setDay(next); if (!next) setTime(""); }} />
      </div>
      <div className="c-field"><label className="c-field__label" htmlFor="deadline-time">{t.deadlineTime} <span className="deadline-zone">{zone}</span></label>
        <div className="deadline-time"><ClockIcon size={20} weight="bold" aria-hidden="true" />
          <input id="deadline-time" className="c-in" type="time" step={60} required={!!day} disabled={!day} value={time}
            onChange={event => setTime(event.currentTarget.value)} />
        </div>
      </div>
    </div>
  </>;
  if (availabilityReturn) return <ActionForm action={setAvailabilityDeadlineAction} className="deadline-form" failure={t.deadlineFailure}
    submit={{ label: t.saveDeadline, pendingLabel: t.saving, className: "c-btn" }} afterSubmit={clearButton()}>{fields}</ActionForm>;
  return <InlineConfigForm action={saveAvailabilityDeadlineInlineAction} className="deadline-form" lang={lang}
    submit={{ label: t.saveDeadline, pendingLabel: t.saving, kind: "primary" }} successText={t.deadlineSaved} afterSubmit={clearButton}>
    {fields}
  </InlineConfigForm>;
}
