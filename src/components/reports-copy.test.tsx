import { createElement, type ComponentProps, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, rs } from '@rstest/core';
import { projectReports } from '@/lib/reports/project';
import { PortalLangProvider } from '@/lib/i18n/portal-lang';
import { REPORTS_COPY } from './reports-messages';

rs.mock('next/link', () => ({ default: ({ href, children, prefetch: _p, ...props }: ComponentProps<'a'> & { prefetch?: boolean }) => createElement('a', { href, ...props }, children) }));
const { CorpReportsView, QuietReportsView, Reports, ReportsView } = await import('./reports');

/** Every key path of a copy table, with each function called on sample arguments. */
function leaves(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value === 'function') {
    const out = (value as (...args: unknown[]) => unknown)(...(path.endsWith('change') ? ['coverage', 'filled'] : path.endsWith('zone') ? ['America/Puerto_Rico'] : /columns|underPlan|overPlan|ofPlanned/.test(path) ? ['Hours'] : [2, 3]));
    return [[path, String(out)]];
  }
  if (Array.isArray(value)) return value.flatMap((item, index) => leaves(item, `${path}[${index}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => leaves(item, path ? `${path}.${key}` : key));
  return [[path, String(value)]];
}
// Values that may read the same in both languages (the locale is a code, not words).
const SAME = new Set(['locale']);

describe('Insights copy (Rondo Spanish, G98)', () => {
  it('has the same keys in English and Spanish, nested objects included', () => {
    expect(leaves(REPORTS_COPY.es).map(([path]) => path)).toEqual(leaves(REPORTS_COPY.en).map(([path]) => path));
  });
  it('writes every value, functions included, in both languages, and no Spanish value is left in English', () => {
    const en = new Map(leaves(REPORTS_COPY.en));
    for (const [path, words] of leaves(REPORTS_COPY.es)) {
      expect(words.trim().length, path).toBeGreaterThan(0);
      expect(en.get(path)?.trim().length, path).toBeGreaterThan(0);
      if (!SAME.has(path)) expect(words, path).not.toBe(en.get(path));
    }
  });
  it('agrees shift-change words with their noun in Spanish', () => {
    expect(REPORTS_COPY.es.change('coverage', 'filled')).toBe('Solicitud de cobertura cubierta');
    expect(REPORTS_COPY.es.change('older', 'sent')).toBe('Cambio de turno anterior enviado');
    expect(REPORTS_COPY.en.change('swap', 'approved')).toBe('Shift trade approved');
  });
});

// A fictional week: one person, one 8 h entry, one filled cover request.
const period = { startDate: '2026-09-21', endDate: '2026-09-27' };
const day = '2026-09-22';
const card = { employeeId: 'E1', employeeName: 'Ana Rivera', timeZone: 'America/Puerto_Rico', ...period, pendingCorrections: 0, corrections: [], entries: [{ id: 'T1', locationId: 'L1', locationName: 'Condado', positionId: 'P1', positionName: 'Barista', sourceKind: 'RECORDED', adjustmentId: null, recordedVersion: 1, startAt: `${day}T12:00:00Z`, endAt: `${day}T20:00:00Z`, rawStartAt: `${day}T12:00:00Z`, rawEndAt: `${day}T20:00:00Z`, breaks: [] }] };
const report = projectReports({ workspaceId: 'W1', timeZone: 'America/Puerto_Rico', observedAt: '2026-10-05T12:00:00Z', period, cards: [{ source: card, sourceHash: 'a'.repeat(32), revision: 0, state: 'DRAFT', history: [] }], schedules: [], requests: [], changes: [{ id: 'C1', requestId: 'X1', requestKind: 'EXCHANGE', eventKind: 'COMPLETED', requestRevision: 1, createdAt: `${day}T21:00:00Z`, sourceDate: day, employeeId: 'E1', outcomeMode: 'AUTOMATIC', kind: 'COVERAGE' }], publications: [], attendanceSources: [], publishedWeeks: ['2026-09-14', '2026-09-21'] });
const spanish = (node: ReactNode) => renderToStaticMarkup(<PortalLangProvider lang="es">{node}</PortalLangProvider>).replace(/[  ]/g, ' ');

describe('Insights unavailable daily projection',()=>{
 it('does not call an unprojectable daily chart an empty period in either language',()=>{
  const broken={...report,summary:{...report.summary,recordedNanoseconds:'1'}};
  const view=createElement(CorpReportsView,{report:broken,state:'ready'});
  const en=renderToStaticMarkup(view),es=spanish(view);
  expect(en).toContain('Couldn’t show recorded time by day');
  expect(en).not.toContain(REPORTS_COPY.en.noTimeInPeriodTitle);
  expect(es).toContain('No se pudo mostrar el tiempo registrado por día');
  expect(es).not.toContain(REPORTS_COPY.es.noTimeInPeriodTitle);
 });
});

describe('Insights in Spanish (Rondo Spanish, G98)', () => {
  it('writes the page frame, periods and Export in Spanish', () => {
    const html = spanish(createElement(Reports, { initialPeriod: period, today: '2026-09-27' }));
    for (const words of ['Informes', 'Esta semana', 'Semana pasada', 'Exportar', 'Descargar CSV', 'Imprimir / Guardar PDF', 'Informes anuales', 'Horas para el bono de Navidad', 'Todas las localidades', 'Cargando…', 'Actualizar', '21–27 sept 2026'])
      expect(html).toContain(words);
    for (const english of ['Insights', 'Last week', 'Export', 'Download CSV', 'Yearly reports', 'All locations', 'Refresh']) expect(html).not.toContain(`>${english}<`);
  });
  it('distinguishes martes and miércoles on the tight axis and announces full dates with hours', () => {
    const second = { ...card.entries[0], id: 'T2', startAt: '2026-09-23T12:00:00Z', endAt: '2026-09-23T20:00:00Z',
      rawStartAt: '2026-09-23T12:00:00Z', rawEndAt: '2026-09-23T20:00:00Z' };
    const twoDays = projectReports({ workspaceId: 'W1', timeZone: card.timeZone, observedAt: report.observedAt, period,
      cards: [{ source: { ...card, entries: [...card.entries, second] }, sourceHash: 'a'.repeat(32), revision: 0, state: 'DRAFT', history: [] }],
      schedules: [], requests: [], changes: [], publications: [], attendanceSources: [], publishedWeeks: [] });
    const view = createElement(CorpReportsView, { report: twoDays, state: 'ready' });
    const html = spanish(view);
    expect([...html.matchAll(/class="c-ins__day-initial">([A-Z])</g)].map(match => match[1])).toEqual(['L','M','X','J','V','S','D']);
    expect(html).toMatch(/miércoles, 23 de septiembre de 2026[^<]*8 h/);
    expect(renderToStaticMarkup(view)).not.toContain('c-ins__day-initial');
  });
  it('writes the board cards in Spanish, with es-PR days and the zone', () => {
    const html = spanish(createElement(CorpReportsView, { report, state: 'ready' }));
    for (const words of ['Tiempo registrado, incluidos los descansos', 'Personas que avisaron que no podían trabajar', 'Personas que solicitaron días libres', 'Horas por día', 'Cómo contamos', 'Estas no son horas de nómina.', 'Hora de Puerto Rico', 'Al ']) expect(html).toContain(words);
    for (const english of ['Hours worked', 'Attendance', 'How we count', 'Puerto Rico time', 'As of']) expect(html).not.toContain(english);
  });
  it('writes the printed report and the Quiet figures in Spanish', () => {
    const printed = spanish(createElement(ReportsView, { report, state: 'ready' }));
    for (const words of ['Tiempo registrado por día', 'Horas por persona', 'Detalles del período', 'Programado y registrado', 'Horas por localidad', 'Notas de entradas', 'Cambios de turno y cobertura', 'Solicitud de cobertura cubierta', 'Estado de aprobación', 'Borrador', 'Definiciones del informe', 'mar, 22 sept'])
      expect(printed).toContain(words);
    for (const english of ['Hours by person', 'Period details', 'Coverage request filled', 'Approval status', 'Draft']) expect(printed).not.toContain(english);
    const quiet = spanish(createElement(QuietReportsView, { report, state: 'ready' }));
    expect(quiet).toContain('Personas sin tiempo');expect(quiet).toContain('Cómo se cuentan');expect(quiet).not.toContain('Time off taken');
  });
  it('writes the state cards in Spanish', () => {
    const html = spanish(createElement(CorpReportsView, { report: null, state: 'access_lost' }));
    expect(html).toContain('Tu sesión terminó');expect(html).toContain('Iniciar sesión');expect(html).not.toContain('Sign in');
  });
});

it.each(['en', 'es'] as const)('keeps historical report timecard links bound to source dates in %s', lang => {
 const html = renderToStaticMarkup(<PortalLangProvider lang={lang}><ReportsView report={report} state="ready" /></PortalLangProvider>);
 const links = [...html.matchAll(/href="([^"]*\/app\/timecards[^"]*)"/g)].map(match => match[1]);
 expect(links.length).toBeGreaterThan(0);
 expect(links.every(href => href === '/app/timecards?start=2026-09-21&amp;end=2026-09-27')).toBe(true);
});

it.each(['en', 'es'] as const)('offers a selected-period timecard link on the interactive %s report, populated or empty', lang => {
 const empty = projectReports({workspaceId:'W1',timeZone:report.timeZone,observedAt:report.observedAt,period,cards:[],schedules:[],requests:[],changes:[],publications:[],attendanceSources:[],publishedWeeks:[]});
 for (const source of [report, empty]) {
  const html = renderToStaticMarkup(<PortalLangProvider lang={lang}><CorpReportsView report={source} state="ready" /></PortalLangProvider>);
  expect(html).not.toContain('c-ins-print');
  expect(html.match(/href="\/app\/timecards\?start=2026-09-21&amp;end=2026-09-27"/g)).toHaveLength(1);
  expect(html).toContain(REPORTS_COPY[lang].reviewTimecards);
 }
 for (const state of ['loading', 'not_allowed', 'access_lost', 'unavailable'] as const) {
  const html = renderToStaticMarkup(<PortalLangProvider lang={lang}><CorpReportsView report={null} state={state} /></PortalLangProvider>);
  expect(html).not.toContain('href="/app/timecards');
 }
});


it.each(['en', 'es'] as const)('counts distinct people and lists the records for both disclosures in %s', lang => {
 const base = {employeeId:'E1',employeeName:'Ana Rivera',status:'APPROVED',date:day,endDate:day,createdAt:day+'T12:00:00Z',locationId:null};
 const source = {...report,
  callouts:[
   {...base,id:'call1',kind:'CALLOUT' as const,locationName:'Condado'},
   {...base,id:'call2',kind:'CALLOUT' as const,locationName:'Santurce'},
   {...base,id:'cancelled',kind:'CALLOUT' as const,employeeId:'E2',employeeName:'Cancelled person',status:'CANCELLED'},
  ],
  timeOffSubmitted:[
   {...base,id:'off1',kind:'TIME_OFF' as const,date:'2026-10-08',endDate:'2026-10-08'},
   {...base,id:'off2',kind:'TIME_OFF' as const,date:'2026-10-10',endDate:'2026-10-11'},
  ],
 };
 const html = renderToStaticMarkup(<PortalLangProvider lang={lang}><CorpReportsView report={source} state="ready" /></PortalLangProvider>);
 const c = REPORTS_COPY[lang];
 expect(html).toContain(c.recordedIncludingBreaks);
 expect(html).toMatch(/>8[\s ]h</);
 for (const label of [c.peopleCalledOff,c.peopleRequestedTimeOff]) {
  expect(html).toContain(`<span>${label}</span><strong class="c-num">1</strong>`);
 }
 expect(html).toContain(c.timeOffSubmittedBasis);
 expect(html).toContain('Santurce');
 // Two call-offs, two time-off requests, and the "By person" plan row (Wave 2).
 expect(html.match(/>Ana Rivera</g)).toHaveLength(5);
 expect(html).not.toContain('Cancelled person');
 expect(html).not.toContain(c.approvedTimeOffDates);
});

it('shows zero with an explanation when the two request lists are empty', () => {
 const html = renderToStaticMarkup(<CorpReportsView report={report} state="ready" />);
 expect(html.match(/<strong class="c-num">0<\/strong>/g)).toHaveLength(2);
 expect(html).toContain(REPORTS_COPY.en.noCalloutsInPeriod);
 expect(html).toContain(REPORTS_COPY.en.noTimeOffSubmitted);
});

it('offers the same period in Timecards when Insights needs a workspace update', () => {
  const html = renderToStaticMarkup(<CorpReportsView report={null} state="schema_missing"
    period={{startDate:'2026-11-23',endDate:'2026-11-29'}} onRetry={() => {}} />);
  expect(html).toContain('This workspace needs an update');
  expect(html).not.toContain('Check your connection');
  expect(html).toContain('Try again');
  expect(html).toContain('href="/app/timecards?start=2026-11-23&amp;end=2026-11-29"');
});

it.each(['en','es'] as const)('keeps a phone Export action and one shared CSV/PDF menu in %s',lang=>{
 const html=renderToStaticMarkup(<PortalLangProvider lang={lang}><Reports initialPeriod={period} today="2026-09-27"/></PortalLangProvider>);
 const nav=html.slice(html.indexOf('c-nav--phone'),html.indexOf('id="report-export-menu"'));
 expect(nav).toContain('popoverTarget="report-export-menu"');
 expect(nav).toContain(REPORTS_COPY[lang].export);
 expect(html.match(/id="report-export-menu"/g)).toHaveLength(1);
 expect(html).toContain(REPORTS_COPY[lang].downloadCsv);expect(html).toContain(REPORTS_COPY[lang].printPdf);
});

/* Wave 2 (Dec 2, 2026; findings 18 and 54): the first card leads with the answer. */
describe('Insights answer line', () => {
 const plain = (node: ReactNode, lang: 'en' | 'es' = 'en') => renderToStaticMarkup(<PortalLangProvider lang={lang}>{node}</PortalLangProvider>).replace(/[\u00a0\u202f]/g, ' ');
 const shift = (id: string, date: string, startTime: string, endTime: string) => ({ id, employeeId: 'E1', locationId: 'L1', locationName: 'Condado', positionId: null, positionName: null, date, startTime, endTime, revisionId: 'R1', revisionNumber: 1, isCalloutApproved: false });
 const source = (overrides: Record<string, unknown> = {}) => projectReports({ workspaceId: 'W1', timeZone: 'America/Puerto_Rico', observedAt: '2026-10-05T12:00:00Z', period,
  cards: [{ source: card, sourceHash: 'a'.repeat(32), revision: 0, state: 'DRAFT', history: [] }], schedules: [shift('S1', day, '08:00', '18:00')], requests: [], changes: [], publications: [], attendanceSources: [], publishedWeeks: ['2026-09-14', '2026-09-21'], ...overrides });

 it.each([['en', '8 h recorded · 2 h under plan'], ['es', '8 h registrado · 2 h por debajo del plan']] as const)('says recorded and under plan on one line in %s', (lang, line) => {
  const html = plain(<CorpReportsView report={source()} state="ready" />, lang);
  expect(html).toContain('<p class="c-ins__labor"><b class="c-num">8 h</b> <span class="c-num">' + line.slice(4) + '</span></p>');
  expect(html).toContain(REPORTS_COPY[lang].byPerson);
  expect(html).toContain(REPORTS_COPY[lang].underPlan('2 h'));
 });
 it('says over plan without a plus sign', () => {
  expect(plain(<CorpReportsView report={source({ schedules: [shift('S1', day, '08:00', '14:00')] })} state="ready" />)).toContain('recorded · 2 h over plan');
 });
 it.each(['en', 'es'] as const)('names a missing plan in %s and shows no difference or zero', lang => {
  const html = plain(<CorpReportsView report={source({ publishedWeeks: [] })} state="ready" />, lang);
  expect(html).toContain(REPORTS_COPY[lang].planNotCompared.unpublished);
  expect(html).not.toContain(REPORTS_COPY[lang].byPerson);
  expect(html).not.toMatch(/0 min (under|over) plan|por (debajo|encima) del plan/);
 });
 it('compares this week so far through yesterday only', () => {
  const week = { startDate: '2026-09-21', endDate: '2026-09-23' };
  const report = projectReports({ workspaceId: 'W1', timeZone: 'America/Puerto_Rico', observedAt: '2026-09-23T15:00:00Z', period: week,
   cards: [{ source: { ...card, ...week }, sourceHash: 'a'.repeat(32), revision: 0, state: 'DRAFT', history: [] }],
   schedules: [shift('S1', day, '08:00', '18:00'), shift('S2', '2026-09-23', '08:00', '17:00')], requests: [], changes: [], publications: [], attendanceSources: [], publishedWeeks: ['2026-09-21'] });
  const html = plain(<CorpReportsView report={report} state="ready" padWeek />);
  expect(html).toContain('8 h</b> <span class="c-num">recorded · 2 h under plan through yesterday</span>');
  expect(html).toContain(REPORTS_COPY.en.byPersonBasisSoFar);
 });
 it('never counts late clock-ins (Jose, Dec 2: not until the early clock-in rule has shipped)', () => {
  const html = plain(<CorpReportsView report={source()} state="ready" />);
  expect(html).not.toMatch(/late clock|Late clock/i);
 });
});
