"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Temporal } from "@js-temporal/polyfill";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr/CalendarBlank";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { businessDate, businessTime, formatBusinessDateTime, localDateTimeToInstant } from "@/lib/business-time";
import { zoneAbbreviation } from "@/lib/time-zone-label";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { EMPLOYMENT_DATES_COPY } from "./employment-date-fields-phase3-copy";
import "./policy-date-time-picker.css";

const words = {
  en: { choose: "Choose date and time", time: "Time", hour: "Hour", minute: "Minute", period: "Period", apply: "Apply", invalid: "The clocks change at this time. Choose another time." },
  es: { choose: "Elegir fecha y hora", time: "Hora", hour: "Hora", minute: "Minuto", period: "Período", apply: "Aplicar", invalid: "El reloj cambia a esta hora. Elige otra hora." },
};
const pad = (n: number) => String(n).padStart(2, "0");
const months = Array.from({length: 12}, (_, index) => index + 1);
const minutes = Array.from({length: 60}, (_, index) => pad(index));

type Props = { id: string; label: string; value: string; timeZone: string; disabled: boolean; onChange: (value: string) => void };

function Select({ label, value, change, children }: { label: string; value: string | number; change: (value: string) => void; children: ReactNode }) {
  return <span className="pdt-select"><select aria-label={label} value={value} onChange={event => change(event.target.value)}>{children}</select>
    <CaretDownIcon size={14} weight="bold" aria-hidden="true" /></span>;
}

export function PolicyDateTimePicker(props: Props) {
  const { id, label, value, disabled } = props;
  const lang = usePortalLang();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // The stored draft already holds the company's wall time. A neutral zone keeps its date and minute intact.
  const formatted = value && formatBusinessDateTime(value + "Z", "UTC", lang, {year: true});
  return <div className="c-field pdt-field">
    <label className="c-field__label" htmlFor={id + "-button"} id={id + "-label"}>{label}</label>
    <button type="button" id={id + "-button"} className="pdt-trigger" ref={trigger} disabled={disabled}
      aria-labelledby={id + "-label " + id + "-value"} aria-haspopup="dialog" aria-expanded={open && !disabled} aria-controls={open ? id + "-dialog" : undefined}
      data-empty={!value || undefined} onClick={() => setOpen(true)}>
      <CalendarBlankIcon size={20} weight="bold" aria-hidden="true" /><span id={id + "-value"}>{formatted || words[lang].choose}</span>
      <CaretDownIcon size={16} weight="bold" aria-hidden="true" />
    </button>
    <input type="hidden" name={id} value={value} disabled={disabled} />
    {open && !disabled && createPortal(<PickerPanel {...props} trigger={trigger} close={() => setOpen(false)} />, document.body)}
  </div>;
}

function PickerPanel({ id, label, value, timeZone, onChange, close, trigger }: Props & { close: () => void; trigger: RefObject<HTMLButtonElement | null> }) {
  const lang = usePortalLang(), t = words[lang], dates = EMPLOYMENT_DATES_COPY[lang], locale = lang === "es" ? "es-PR" : "en-US";
  const [now] = useState(() => new Date());
  const today = businessDate(now, timeZone);
  const [initialDay, initialTime] = value.split("T");
  const [day, setDay] = useState(initialDay || today);
  const [cursor, setCursor] = useState(() => Temporal.PlainDate.from(day));
  const [year, setYear] = useState(String(cursor.year).padStart(4, "0"));
  const [time, setTime] = useState(initialTime || businessTime(now, timeZone));
  const [error, setError] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const focusDay = useRef(false);
  const [hour, minute] = time.split(":");
  const hour24 = Number(hour);
  const validYear = /^\d{4}$/.test(year) && Number(year) >= 1;
  const local = day + "T" + time;
  let zone = timeZone.replaceAll("_", " ");
  try { zone = zoneAbbreviation(timeZone, new Date(localDateTimeToInstant(local, timeZone))); } catch { /* The user can choose another wall time. */ }

  useLayoutEffect(() => {
    const panel = dialog.current, anchor = trigger.current;
    if (!panel || !anchor) return;
    panel.showModal();
    const position = () => {
      if (window.matchMedia("(max-width: 600px)").matches) return;
      const edge = 8, rect = anchor.getBoundingClientRect();
      const width = Math.min(368, window.innerWidth - edge * 2);
      panel.style.width = width + "px";
      panel.style.left = Math.max(edge, Math.min(rect.left, window.innerWidth - edge - width)) + "px";
      const height = panel.offsetHeight, bottom = window.innerHeight - edge;
      const top = rect.bottom + edge + height <= bottom ? rect.bottom + edge : rect.top - height - edge;
      panel.style.top = Math.max(edge, Math.min(top, bottom - height)) + "px";
    };
    position();
    panel.querySelector<HTMLButtonElement>('[data-calendar-day][tabindex="0"]')?.focus({preventScroll:true});
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      panel.close();
      anchor.focus({preventScroll: true});
    };
  }, [trigger]);

  useLayoutEffect(() => {
    if (focusDay.current) {
      focusDay.current = false;
      dialog.current?.querySelector<HTMLButtonElement>('[data-calendar-day][tabindex="0"]')?.focus();
    }
  }, [cursor]);

  function navigate(next: Temporal.PlainDate) {
    if (next.year < 1 || next.year > 9999) return;
    setCursor(next);
    setYear(String(next.year).padStart(4, "0"));
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, date: Temporal.PlainDate) {
    const offset: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -(date.dayOfWeek % 7), End: 6 - date.dayOfWeek % 7 };
    if (!(event.key in offset) && event.key !== "PageUp" && event.key !== "PageDown") return;
    event.preventDefault();
    const next = event.key in offset ? date.add({days: offset[event.key]}) : date.add({months: event.key === "PageUp" ? -1 : 1});
    focusDay.current = true;
    navigate(next);
  }
  function commit(next: string) {
    if (next !== value) onChange(next);
    close();
  }
  function apply() {
    if (local !== value) {
      try { localDateTimeToInstant(local, timeZone); } catch { setError(true); return; }
    }
    commit(local);
  }
  const first = cursor.with({day: 1});
  return <dialog ref={dialog} id={id + "-dialog"} lang={lang} className="pdt-panel" aria-labelledby={id + "-heading"}
    onCancel={event => { event.preventDefault(); close(); }}
    onPointerDown={event => { if (event.target !== dialog.current) return;
      const r = event.currentTarget.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
    }}
    onInput={event => event.stopPropagation()} onChange={event => { event.stopPropagation(); setError(false); }}>
    <header className="pdt-heading"><h2 id={id + "-heading"}>{label}</h2><span>{zone}</span></header>
    <div className="pdt-month">
      <button type="button" aria-label={dates.previous} disabled={cursor.year === 1 && cursor.month === 1} onClick={() => navigate(cursor.subtract({months: 1}))}><CaretLeftIcon size={18} weight="bold" aria-hidden="true" /></button>
      <div className="pdt-month-value">
        <Select label={dates.month} value={cursor.month} change={v => navigate(cursor.with({month: Number(v)}))}>
          {months.map(month => <option key={month} value={month}>{first.with({month}).toLocaleString(locale, {month:"long"})}</option>)}
        </Select>
        <input aria-label={dates.year} value={year} inputMode="numeric" maxLength={4} autoComplete="off" aria-invalid={!validYear || undefined}
          onFocus={event => event.target.select()} onChange={event => { const text = event.target.value; setYear(text);
            if (/^\d{4}$/.test(text) && Number(text) >= 1) setCursor(cursor.with({year: Number(text)}));
          }} />
      </div>
      <button type="button" aria-label={dates.next} disabled={cursor.year === 9999 && cursor.month === 12} onClick={() => navigate(cursor.add({months: 1}))}><CaretRightIcon size={18} weight="bold" aria-hidden="true" /></button>
    </div>
    {!validYear && <p role="status">{dates.yearFormat}</p>}
    <div className="pdt-weekdays" aria-hidden="true">{Array.from({length:7}, (_, i) => <span key={i}>{Temporal.PlainDate.from("2023-01-01").add({days:i}).toLocaleString(locale,{weekday:"short"})}</span>)}</div>
    <div className="pdt-grid" role="group" aria-label={first.toLocaleString(locale,{month:"long",year:"numeric"})}>
      {Array.from({length: cursor.daysInMonth}, (_, i) => {
        const date = first.with({day:i+1}), iso = date.toString();
        return <button key={iso} type="button" data-calendar-day="" disabled={!validYear} aria-label={date.toLocaleString(locale,{year:"numeric",month:"long",day:"numeric"})}
          aria-pressed={iso === day} aria-current={iso === today ? "date" : undefined} tabIndex={date.day === cursor.day ? 0 : -1}
          style={i === 0 ? {gridColumnStart: first.dayOfWeek % 7 + 1} : undefined} onKeyDown={event => keyboard(event,date)}
          onClick={() => { setDay(iso); navigate(date); setError(false); }}>{date.day}</button>;
      })}
    </div>
    <div className="pdt-time" role="group" aria-label={t.time}><span>{t.time}</span>
      <Select label={t.hour} value={hour24 % 12 || 12} change={v => setTime(pad(Number(v)%12 + (hour24>=12 ? 12 : 0)) + ":" + minute)}>
        {months.map(h => <option key={h} value={h}>{h}</option>)}</Select>
      <Select label={t.minute} value={minute} change={v => setTime(hour + ":" + v)}>{minutes.map(m => <option key={m}>{m}</option>)}</Select>
      <Select label={t.period} value={hour24 < 12 ? "AM" : "PM"} change={v => setTime(pad(hour24%12 + (v === "PM" ? 12 : 0)) + ":" + minute)}>
        <option value="AM">{lang === "es" ? "a. m." : "AM"}</option><option value="PM">{lang === "es" ? "p. m." : "PM"}</option></Select>
    </div>
    {error && <p role="alert">{t.invalid}</p>}
    <footer className="pdt-actions">{value && <button type="button" onClick={() => commit("")}>{dates.clear}</button>}
      <button type="button" onClick={close}>{dates.cancel}</button><button type="button" data-primary="" disabled={!validYear} onClick={apply}>{t.apply}</button>
    </footer>
  </dialog>;
}
