import type { AuthLang } from '../auth-copy';
import type { FirstWeekStepId } from './first-week';

type ActivationCopy = {
  language: string;
  languageSaved: string;
  languageSaveFailed: string;
  checklist: string;
  complete: string;
  pending: string;
  progressUnavailable: string;
  steps: Record<FirstWeekStepId, string>;
  /** Dec 2 decisions (Jose): each step's one-line reason, under its title. */
  reasons: Record<FirstWeekStepId, string>;
};

export const activationCopy = {
  en: {
    language: 'Language',
    languageSaved: 'Language saved.',
    languageSaveFailed: 'We couldn’t confirm your language. Try again.',
    checklist: 'First-week setup',
    complete: 'Complete',
    pending: 'To do',
    progressUnavailable: 'We couldn’t load your setup progress. Try again.',
    steps: {
      ROSTER: 'Add a team member',
      LOCATION_AND_RULES: 'Set up locations and staffing rules',
      FIRST_SCHEDULE_PUBLISHED: 'Publish your first schedule',
      TABLET_SETUP: 'Register a time clock tablet',
      FIRST_TIMECARD_REVIEW: 'Review your first timecard',
    },
    reasons: {
      ROSTER: 'So you have people to put on the schedule',
      LOCATION_AND_RULES: 'So we know how many people each location needs',
      FIRST_SCHEDULE_PUBLISHED: 'Your team sees their shifts once you publish',
      TABLET_SETUP: 'So your team can clock in at work',
      FIRST_TIMECARD_REVIEW: 'So hours are right before payday',
    },
  },
  es: {
    language: 'Idioma',
    languageSaved: 'Se guardó el idioma.',
    languageSaveFailed: 'No pudimos confirmar tu idioma. Inténtalo de nuevo.',
    checklist: 'Configuración de la primera semana',
    complete: 'Completado',
    pending: 'Pendiente',
    progressUnavailable: 'No pudimos cargar el progreso de la configuración. Inténtalo de nuevo.',
    steps: {
      ROSTER: 'Añade a alguien a tu equipo',
      LOCATION_AND_RULES: 'Configura las localidades y las reglas de personal',
      FIRST_SCHEDULE_PUBLISHED: 'Publica tu primer horario',
      TABLET_SETUP: 'Registra una tableta para ponchar',
      FIRST_TIMECARD_REVIEW: 'Revisa tu primera tarjeta de tiempo',
    },
    reasons: {
      ROSTER: 'Para tener a quién poner en el horario',
      LOCATION_AND_RULES: 'Para saber cuánta gente necesita cada localidad',
      FIRST_SCHEDULE_PUBLISHED: 'Tu equipo ve sus turnos cuando lo publicas',
      TABLET_SETUP: 'Para que tu equipo pueda ponchar en el trabajo',
      FIRST_TIMECARD_REVIEW: 'Para que las horas estén bien antes del día de pago',
    },
  },
} as const satisfies Record<AuthLang, ActivationCopy>;
