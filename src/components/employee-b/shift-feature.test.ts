// Web catch-up, gap 1 (Dec 9, 2026): the dial's maths, the countdown and Add to calendar, against the iPhone's rules.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from '@rstest/core';
import {arcPath, countdown, dayFraction, dialLength, durationText, nowOnDial, wallClock} from './shift-dial';
import {opaqueUid, shiftIcs} from './shift-ics';
import {FEATURE_COPY} from './feature-copy';

const zone = 'America/Puerto_Rico';

describe('the dial', () => {
  it('puts midnight at the top and runs a shift past midnight into the next day', () => {
    expect(dayFraction('00:00')).toBe(0);
    expect(dayFraction('06:00')).toBe(0.25);
    expect(dayFraction('19:36')).toBeCloseTo(0.8166, 3);
    expect(dialLength('09:00', '17:00')).toBeCloseTo(1 / 3, 5);
    expect(dialLength('22:00', '06:00')).toBeCloseTo(1 / 3, 5);
    expect(dialLength('08:00', '08:00')).toBe(1);
  });
  it('draws an arc clockwise from the start, the long way round past half a day, and a whole day as a circle', () => {
    // 6:00 is the right-hand side (x = 76 + 71), noon the bottom (y = 76 + 71).
    expect(arcPath(0.25, 0.25)).toBe('M 147 76 A 71 71 0 0 1 76 147');
    expect(arcPath(0, 0.75)).toMatch(/ 0 1 1 /);
    expect(arcPath(0, 1)).toMatch(/^M 76 5 A 71 71 0 1 1 75.99 5$/);
  });
  it('places now only while the shift is under a day away or under way', () => {
    const startAt = '2026-11-18T13:00:00Z', endAt = '2026-11-18T21:00:00Z';
    expect(nowOnDial(startAt, endAt, Date.parse('2026-11-17T22:00:00Z'), zone)).toBeCloseTo(18 / 24, 5);
    expect(nowOnDial(startAt, endAt, Date.parse('2026-11-16T22:00:00Z'), zone)).toBeNull();
    expect(nowOnDial(startAt, endAt, Date.parse('2026-11-18T22:00:00Z'), zone)).toBeNull();
    expect(wallClock('2026-11-18T13:05:00Z', zone)).toBe('09:05');
  });
});

describe('the countdown', () => {
  const now = Date.parse('2026-11-17T22:00:00Z');
  it('rounds up to the next minute and stops at a day, as the iPhone does', () => {
    expect(countdown('2026-11-17T22:00:30Z', now)).toEqual({hours: 0, minutes: 1});
    expect(countdown('2026-11-18T00:13:00Z', now)).toEqual({hours: 2, minutes: 13});
    expect(countdown('2026-11-18T21:59:59Z', now)).toEqual({hours: 24, minutes: 0});
    expect(countdown('2026-11-18T22:00:00Z', now)).toBeNull();
    expect(countdown('2026-11-17T21:59:00Z', now)).toBeNull();
  });
  it('keeps each number with its unit', () => {
    expect(durationText({hours: 2, minutes: 13})).toBe('2 h 13 min');
    expect(durationText({hours: 3, minutes: 0})).toBe('3 h');
    expect(durationText({hours: 0, minutes: 45})).toBe('45 min');
  });
});

describe('Add to calendar', () => {
  const ics = shiftIcs({startAt: '2026-11-18T13:00:00.000Z', endAt: '2026-11-18T21:00:00.000Z', title: 'Shift at Calle Loíza, Condado',
    location: 'Calle Loíza 1500\nSan Juan', uid: 'own-wed-ep', now: Date.parse('2026-11-17T22:00:00Z')});
  it('is one event at the shift’s exact instants, with only its title and place', () => {
    expect(ics.split('\r\n')).toEqual(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NEVORA//Employee web//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT', 'UID:5f01621889798a24@nevora', 'DTSTAMP:20261117T220000Z', 'DTSTART:20261118T130000Z', 'DTEND:20261118T210000Z',
      'SUMMARY:Shift at Calle Loíza\\, Condado', 'LOCATION:Calle Loíza 1500\\nSan Juan', 'END:VEVENT', 'END:VCALENDAR', '']);
  });
  it('names the event by a one-way hash, so no shift or assignment ID reaches the calendar', () => {
    expect(ics).not.toContain('own-wed');
    expect(opaqueUid('own-wed-ep')).toBe(opaqueUid('own-wed-ep'));
    expect(opaqueUid('own-wed-ep')).not.toBe(opaqueUid('own-wed-ep2'));
  });
  it('folds long lines at 75 octets', () => {
    const long = shiftIcs({startAt: '2026-11-18T13:00:00Z', endAt: '2026-11-18T21:00:00Z', title: 'Shift at ' + 'Á'.repeat(60), location: 'x', uid: 'u'});
    for (const line of long.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(long).toContain('\r\n ');
  });
});

describe('the words', () => {
  it('match in both languages, with no exclamation marks, em dashes or stray English in Spanish', () => {
    expect(Object.keys(FEATURE_COPY.es).sort()).toEqual(Object.keys(FEATURE_COPY.en).sort());
    const all = (lang: 'en' | 'es') => Object.values(FEATURE_COPY[lang]).map(value => typeof value === 'function' ? (value as (arg: string) => string)('Condado') : value).join(' | ');
    for (const lang of ['en', 'es'] as const) { expect(all(lang)).not.toMatch(/[!¡—]/); }
    expect(all('es')).not.toMatch(/\b(Shift|Starts|Ends|Calendar|Schedule|Coworkers|offline)\b/);
    expect(FEATURE_COPY.es.workingWithYou).toBe('Trabajan contigo');
    expect(FEATURE_COPY.es.leadForShift).toBe('Líder de este turno');
  });
});

describe('shift-feature.css', () => {
  const css = readFileSync(join(__dirname, 'shift-feature.css'), 'utf8');
  it('draws the arc in only when motion is welcome, and puts the dial above the facts under 360px and at 200% text', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.eb-dial__arc \{ stroke-dasharray: 1 1; animation: eb-dial-draw 0\.9s ease-out 0\.2s both; \}/);
    expect(css).toMatch(/@media \(max-width: 359px\) \{[^}]*\.eb-fe__top \{ flex-direction: column;/);
    expect(css).toContain('html[data-text-step="200"] .app-shell[data-nv-b] .b-feature .eb-fe__top { flex-direction: column;');
    expect(css).toContain('html[data-text-step="200"] .eb-dial { width: 168px; height: 168px; }');
  });
});
