/* Add to calendar (web catch-up, gap 1, Dec 9, 2026): one event as an .ics file made in the browser, so there is no
 * server route and no calendar access. The event is "Shift at {place}" at the shift's address (or the place's name), at
 * the shift's exact start and end; no coworker names, notes or IDs go into the person's calendar (the iPhone's rule). */

const stamp = (at: string | number) => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
/** RFC 5545 text: backslash, semicolon and comma escaped, line breaks as \n. */
const text = (value: string) => value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines longer than 75 octets fold onto continuation lines that start with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let current = '';
  for (const char of line) {
    if (bytes.encode(current + char).length > (out.length ? 74 : 75)) { out.push(current); current = char; } else current += char;
  }
  out.push(current);
  return out.join('\r\n ');
}

export function shiftIcs({startAt, endAt, title, location, uid, now = Date.now()}: {startAt: string; endAt: string; title: string; location: string; uid: string; now?: number}): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NEVORA//Employee web//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${uid}@nevora`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(startAt)}`, `DTEND:${stamp(endAt)}`,
    `SUMMARY:${text(title)}`, `LOCATION:${text(location)}`, 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

/** Saves the file through the browser's own download (the person opens it in their calendar). */
export function downloadIcs(contents: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([contents], {type: 'text/calendar;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url; link.download = fileName; link.rel = 'noopener';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
