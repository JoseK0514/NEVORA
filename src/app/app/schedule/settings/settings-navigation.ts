import { rosterHref, rosterReturnHref, withRosterReturn } from "@/lib/scheduling/roster-return";
export const settingsWords = {
 en: {title: "Schedule settings", shiftTimes: "Shift times", shiftDetail: "Recurring hours and staffing for each location", activity: "Schedule activity", activityDetail: "Publications, confirmations and recent events", back: "Schedule settings", timesHelp: "Set the hours and people needed each week. These guide Fill the week and coverage checks; they do not assign people.",
  claimsTitle: "Open shift claims", claimsLabel: "When someone claims an open shift", claimsOwner: "Wait for the Owner", claimsAutomatic: "Publish automatically",
  claimsHelp: "This applies to new claims. With Owner confirmation, the shift is reserved until you publish it. Draft schedules still need to be published.",
  claimsSaved: "Open shift settings saved.", saveClaims: "Save open shift settings"},
 es: {title: "Ajustes del horario", shiftTimes: "Horarios de turno", shiftDetail: "Horas y personal recurrentes por localidad", activity: "Actividad del horario", activityDetail: "Publicaciones, confirmaciones y eventos recientes", back: "Ajustes del horario", timesHelp: "Define las horas y personas necesarias cada semana. Guían Completar la semana y la revisión de cobertura; no asignan personas.",
  claimsTitle: "Turnos disponibles", claimsLabel: "Cuando alguien toma un turno disponible", claimsOwner: "Esperar al dueño", claimsAutomatic: "Publicar automáticamente",
  claimsHelp: "Esto aplica a los turnos que se tomen a partir de ahora. Con la confirmación del dueño, el turno queda reservado hasta que lo publiques. Los horarios en borrador aún se tienen que publicar.",
  claimsSaved: "Guardaste los ajustes de turnos disponibles.", saveClaims: "Guardar ajustes de turnos"},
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
