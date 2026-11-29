import { addDays } from '@/lib/date-utils';
import type { CopyCommand } from '@/lib/scheduling/copy-command';

export const reuseCopy = {
  en: {
    title: 'Reuse a week', previous: 'Previous week', copy: 'Copy shifts', cancel: 'Cancel',
    confirm: 'Copy these shifts?', all: 'All locations',
    effect: 'Adds shifts without replacing existing ones. Conflicts may be skipped. Review the result before publishing.',
    source: 'From', target: 'To', savedLocations: 'Locations saved in this template',
    template: 'Saved template',
  },
  es: {
    title: 'Reutilizar una semana', previous: 'Semana anterior', copy: 'Copiar turnos', cancel: 'Cancelar',
    confirm: '¿Copiar estos turnos?', all: 'Todas las localidades',
    effect: 'Añade turnos sin reemplazar los existentes. Se pueden omitir conflictos. Revisa el resultado antes de publicar.',
    source: 'Desde', target: 'Hasta', savedLocations: 'Localidades guardadas en esta plantilla',
    template: 'Plantilla guardada',
  },
} as const;

/** Include the year: saved or future weeks must not look like the current week. */
export function reuseWeek(week: string, lang: 'en' | 'es') {
  const fmt = new Intl.DateTimeFormat(lang === 'es' ? 'es-PR' : 'en-US', {timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
  return `${fmt.format(new Date(`${week}T12:00:00Z`))} – ${fmt.format(new Date(`${addDays(week,6)}T12:00:00Z`))}`;
}
export function copyContext(command: CopyCommand, lang: 'en' | 'es', templateName?: string) {
  const t = reuseCopy[lang];
  return {
    source: command.kind === 'PREVIOUS_WEEK' ? reuseWeek(addDays(command.weekStart,-7),lang) : templateName ?? t.template,
    target: reuseWeek(command.weekStart,lang),
    locations: command.kind === 'PREVIOUS_WEEK' ? t.all : t.savedLocations,
  };
}
