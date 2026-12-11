/**
 * No-show history for the Owner's iPhone (Dec 10, 2026): the web's person page Attendance ("No-show history", shifts
 * recorded in Timecards as Didn't work with No notice), read-only and twenty at a time. The web's own read keeps every
 * rule (Owner only, never the Owner's own record, the safe absence projection only).
 */

/** "2026-12-01:123": the date and sequence of the last record on the page before. Anything else isn't a cursor. */
export function isNoShowCursor(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2}):(\d{1,19})$/.exec(value);
  if (!match) return false;
  const [, y, m, d, sequence] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (date.getUTCFullYear() !== Number(y) || date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) return false;
  const n = BigInt(sequence);
  return n > BigInt(0) && n <= BigInt('9223372036854775807') && !sequence.startsWith('0');
}

type Page = { name: string; records: { sequence: string; date: string; location: string; punchNeedsReview: boolean }[]; next: string | null; hasNewer: boolean };

/** Newest first, as the web lists them. `next` is the cursor for older records, or null at the end. */
export function projectNoShows(page: Page) {
  return {
    name: page.name, next: page.next, older: page.hasNewer,
    records: page.records.map(r => ({ id: r.sequence, date: r.date, location: r.location, punchNeedsReview: r.punchNeedsReview === true })),
  };
}
