import { rosterHref, rosterReturnHref, withRosterReturn } from "@/lib/scheduling/roster-return";
export const settingsWords = {
 en: {title: "Schedule settings", shiftTimes: "Shift times", shiftDetail: "Recurring hours and staffing for each location", activity: "Schedule activity", activityDetail: "Publications, confirmations and recent events", back: "Schedule settings", timesHelp: "Set the hours and people needed each week. These guide Fill the week and coverage checks; they do not assign people."},
 es: {title: "Ajustes del horario", shiftTimes: "Horarios de turno", shiftDetail: "Horas y personal recurrentes por localidad", activity: "Actividad del horario", activityDetail: "Publicaciones, confirmaciones y eventos recientes", back: "Ajustes del horario", timesHelp: "Define las horas y personas necesarias cada semana. Guían Completar la semana y la revisión de cobertura; no asignan personas."},
} as const;
export function scheduleSettingsLinks(week: string, value: unknown) {
 const candidate = rosterReturnHref(value);
 const context = candidate && new URL(candidate, "https://nevora.invalid").searchParams.get("week") === week ? candidate : rosterHref(week);
 return {context, settings: withRosterReturn(`/app/schedule/settings?week=${week}`,context), times: withRosterReturn(`/app/schedule/shift-times?week=${week}`,context), activity: withRosterReturn(`/app?week=${week}&view=activity`,context)};
}

/** A coverage removal returns to the same validated planner scope. Older callers without context retain their destination. */
export function coverageRemovalReturn(value: unknown) {
 const context = rosterReturnHref(value);
 if (!context) return "/app/schedule/settings?windowDeleted=1";
 const week = new URL(context, "https://nevora.invalid").searchParams.get("week")!;
 return withRosterReturn(`/app/schedule/settings?week=${week}&windowDeleted=1`, context);
}
