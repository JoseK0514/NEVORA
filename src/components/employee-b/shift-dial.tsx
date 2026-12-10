import type {ReactNode} from 'react';

/* The next shift on a 24-hour dial (Jose, Dec 8, 2026: "lets do the dial"; the iPhone's ShiftDial). Midnight at the top
 * and noon at the bottom, so a shift past midnight wraps the way it feels. The shift is the one mint arc; a coral dot
 * marks now while the shift is under a day away or under way. The centre counts down, or shows the weekday and date when
 * the shift is further off. The whole dial is aria-hidden: the card's words say every fact, the countdown included. */

const SIDE = 152, RING = 10, OUTER = SIDE / 2 - RING / 2, MARK = OUTER - RING - 3, C = SIDE / 2;

/** "19:36" as a share of the day, from midnight. */
export function dayFraction(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? (h * 60 + m) / 1440 : 0;
}

/** The share of the day a shift covers; an end at or before the start is the next day. */
export function dialLength(start: string, end: string): number {
  const from = dayFraction(start), to = dayFraction(end);
  return to > from ? to - from : to + 1 - from;
}

/** How far off an instant is, in whole hours and minutes, rounded up to the next minute. Null once it has passed, and a
 * day or more ahead, where the day says enough (the iPhone's Countdown.until). */
export function countdown(to: string, now: number): {hours: number; minutes: number} | null {
  const seconds = (Date.parse(to) - now) / 1000;
  if (!(seconds > 0) || seconds >= 86_400) return null;
  const total = Math.ceil(seconds / 60);
  return {hours: Math.floor(total / 60), minutes: total % 60};
}

/** "2 h 15 min", "3 h", "45 min": each number keeps its unit (the units are the same in Spanish). */
export function durationText(left: {hours: number; minutes: number}): string {
  return [left.hours > 0 ? `${left.hours} h` : null, left.minutes > 0 || left.hours === 0 ? `${left.minutes} min` : null].filter(Boolean).join(' ');
}

const wallFormats = new Map<string, Intl.DateTimeFormat>();
/** The wall clock in a zone, "07:05". */
export function wallClock(at: string | number, zone: string): string {
  let format = wallFormats.get(zone);
  if (!format) { format = new Intl.DateTimeFormat('en-GB', {timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}); wallFormats.set(zone, format); }
  return format.format(new Date(at));
}

/** Where now falls on the dial, only while the shift is under a day away or under way. */
export function nowOnDial(startAt: string, endAt: string, now: number, zone: string): number | null {
  const soon = Date.parse(startAt) - now < 86_400_000 && Date.parse(endAt) > now;
  return soon ? dayFraction(wallClock(now, zone)) : null;
}

const point = (fraction: number, radius: number) => {
  const angle = (fraction * 360 - 90) * Math.PI / 180;
  return {x: +(C + Math.cos(angle) * radius).toFixed(2), y: +(C + Math.sin(angle) * radius).toFixed(2)};
};

/** The SVG path of an arc from `start` (a share of the day) clockwise for `length`. A whole day is a circle. */
export function arcPath(start: number, length: number, radius = OUTER): string {
  if (length >= 0.9999) return `M ${C} ${C - radius} A ${radius} ${radius} 0 1 1 ${C - 0.01} ${C - radius}`;
  const a = point(start, radius), b = point(start + length, radius);
  return `M ${a.x} ${a.y} A ${radius} ${radius} 0 ${length > 0.5 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

export function ShiftDial({start, end, now, centre}: {
  /** The shift's wall-clock start and end, "HH:MM". */
  start: string; end: string;
  /** Now on the dial (a share of the day), or null to leave it off. */
  now: number | null;
  centre: ReactNode;
}) {
  const dot = now === null ? null : point(now, OUTER);
  return <div className="eb-dial" aria-hidden="true">
    <svg viewBox={`0 0 ${SIDE} ${SIDE}`} focusable="false">
      <circle className="eb-dial__track" cx={C} cy={C} r={OUTER} fill="none" strokeWidth={RING}/>
      {[0, 0.25, 0.5, 0.75].map(quarter => { const at = point(quarter, MARK); return <circle key={quarter} className="eb-dial__mark" cx={at.x} cy={at.y} r={1.5}/>; })}
      <path className="eb-dial__arc" d={arcPath(dayFraction(start), dialLength(start, end))} fill="none" strokeWidth={RING} strokeLinecap="round" pathLength={1}/>
      {dot ? <circle className="eb-dial__now" cx={dot.x} cy={dot.y} r={4.5} strokeWidth={2.5}/> : null}
    </svg>
    <div className="eb-dial__c">{centre}</div>
  </div>;
}

/** The centre while counting: the caption over "2 h 15 min", figures bold and units light, on one line where it fits. */
export function DialCountdown({caption, left}: {caption: string; left: {hours: number; minutes: number}}) {
  return <>
    <span className="eb-dial__cap">{caption}</span>
    <span className="eb-dial__left">
      {left.hours > 0 ? <span className="eb-nb"><b>{left.hours}</b>{' '}h</span> : null}
      {left.hours > 0 && left.minutes > 0 ? ' ' : null}
      {left.minutes > 0 || left.hours === 0 ? <span className="eb-nb"><b>{left.minutes}</b>{' '}min</span> : null}
    </span>
  </>;
}

/** The centre for a shift a day or more away: the short weekday over the date number. */
export function DialDay({weekday, day}: {weekday: string; day: string}) {
  return <><span className="eb-dial__cap">{weekday}</span><span className="eb-dial__day">{day}</span></>;
}
