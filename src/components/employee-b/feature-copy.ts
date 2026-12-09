/* Web catch-up, gap 1 (Dec 9, 2026): the words of Employee Home's feature card, in the iPhone's wording (Localizable
 * strings, emp-premium). Spanish uses tú; no English except NEVORA, Clocker and Wi‑Fi. */
const en = {
  nextShift: 'Next shift', onShiftNow: 'On shift now', now: 'Now',
  startsIn: 'starts in', endsIn: 'ends in',
  startsInSpoken: (left: string) => `Starts in ${left}`, endsInSpoken: (left: string) => `Ends in ${left}`,
  starts: 'Starts', ends: 'Ends', nextDay: 'next day',
  leadForShift: 'Lead for this shift',
  workingWithYou: 'Working with you',
  nobodyElse: (place: string) => `No one else is scheduled at ${place} during this shift.`,
  coworkersFailed: 'Coworkers didn’t load.', coworkersOffline: 'You’re offline. Coworkers didn’t load.',
  coworkersStale: 'Coworkers didn’t refresh.', coworkersLoading: 'Loading coworkers',
  moreCoworkers: 'More people work this shift than shown here.',
  tryAgain: 'Try again', tryAgainCoworkers: 'Try loading coworkers again',
  addToCalendar: 'Add to calendar', addToCalendarFor: (day: string) => `Add the shift on ${day} to your calendar`,
  calendarTitle: (place: string) => `Shift at ${place}`,
  noUpcomingTitle: 'No upcoming shifts', noUpcomingLine: 'New shifts show up here once they’re published.',
  viewSchedule: 'View schedule',
};
export type FeatureCopy = typeof en;
const es: FeatureCopy = {
  nextShift: 'Próximo turno', onShiftNow: 'En turno ahora', now: 'Ahora',
  startsIn: 'empieza en', endsIn: 'termina en',
  startsInSpoken: left => `Empieza en ${left}`, endsInSpoken: left => `Termina en ${left}`,
  starts: 'Empieza', ends: 'Termina', nextDay: 'día siguiente',
  leadForShift: 'Líder de este turno',
  workingWithYou: 'Trabajan contigo',
  nobodyElse: place => `Nadie más tiene turno en ${place} a esa hora.`,
  coworkersFailed: 'Tus compañeros no cargaron.', coworkersOffline: 'No tienes conexión. Tus compañeros no cargaron.',
  coworkersStale: 'Tus compañeros no se actualizaron.', coworkersLoading: 'Cargando tus compañeros',
  moreCoworkers: 'Hay más personas en este turno de las que se muestran aquí.',
  tryAgain: 'Intentar de nuevo', tryAgainCoworkers: 'Intentar cargar tus compañeros de nuevo',
  addToCalendar: 'Añadir al calendario', addToCalendarFor: day => `Añadir el turno del ${day} a tu calendario`,
  calendarTitle: place => `Turno en ${place}`,
  noUpcomingTitle: 'No tienes turnos próximos', noUpcomingLine: 'Los turnos nuevos aparecen aquí cuando se publican.',
  viewSchedule: 'Ver horario',
};
export const FEATURE_COPY = {en, es} as const;
export const featureCopy = (lang: 'en' | 'es' = 'en'): FeatureCopy => FEATURE_COPY[lang] ?? en;
