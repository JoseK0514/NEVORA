import { formatPortalCopy } from '@/lib/i18n/format-portal-copy';

export const copy = {
  en: {
    // src/components/manager-time-corrections.tsx:27
    weCouldnTConfirmYourDecisionTryAgainItWon: "We couldn’t confirm your decision. Try again; it won’t be applied twice.",
    // src/components/manager-time-corrections.tsx:28
    correctionApprovedTheOriginalRecordedPunchRemainsUnchanged: "Correction approved. The original recorded punch remains unchanged.",
    // src/components/manager-time-corrections.tsx:29
    correctionDeclinedTheOriginalRecordedPunchRemainsUnchanged: "Correction declined. The original recorded punch remains unchanged.",
    // src/components/manager-time-corrections.tsx:38
    correctionApproved: "Correction approved",
    // src/components/manager-time-corrections.tsx:38
    nothingElseIsWaiting: "Nothing else is waiting.",
    // src/components/manager-time-corrections.tsx:38
    theTimecardShowsTheNewTimesTheOriginalClockTimes: "The timecard shows the new times. The original clock times stay in its history.",
    // src/components/manager-time-corrections.tsx:39
    correctionDeclined: "Correction declined",
    // src/components/manager-time-corrections.tsx:39
    theTimecardKeepsItsRecordedTimes: "The timecard keeps its recorded times.",
    // src/components/manager-time-corrections.tsx:47
    declineTheCorrectionForName: "Decline the correction for {name}?",
    // src/components/manager-time-corrections.tsx:48
    keepTheCorrectionRequestForName: "Keep the correction request for {name}",
    // src/components/manager-time-corrections.tsx:48
    declineCorrectionForName: "Decline correction for {name}",
    // src/components/manager-time-corrections.tsx:50
    decline: "Decline",
    // src/components/manager-time-corrections.tsx:51
    approveCorrectionForName: "Approve correction for {name}",
    // src/components/manager-time-corrections.tsx:51
    approve: "Approve",
    // src/components/manager-time-corrections.tsx:55
    missingTime: "Missing time",
    // src/components/manager-time-corrections.tsx:56
    breaknameBreak: "{breakName} break",
    // src/components/manager-time-corrections.tsx:56
    recordedBreak: "Recorded break",
    // src/components/manager-time-corrections.tsx:64
    thisRequestChangedWhileYouWereReviewingItRefreshTo: "This request changed while you were reviewing it. Refresh to see the latest.",
    // src/components/manager-time-corrections.tsx:67
    thisPeriodIsFinalizedReopenItInTimecardsBeforeReviewing: "This period is finalized. Reopen it in Timecards before reviewing this correction.",
    // src/components/manager-time-corrections.tsx:68
    independentReviewRequired: "A different authorized reviewer must decide this request.",
    // src/components/manager-time-corrections.tsx:69
    theRecordedTimesChangedRefreshBeforeDeciding: "The recorded times changed. Refresh before deciding.",
    // src/components/manager-time-corrections.tsx:70
    theseTimesOverlapAnotherEntry: "These times overlap another entry.",
    // src/components/manager-time-corrections.tsx:71
    thisPersonIsStillClockedInCorrectItAfterThey: "This person is still clocked in. Correct it after they clock out.",
    // src/components/manager-time-corrections.tsx:72
    theEndTimeMustBeAfterTheStartTime: "The end time must be after the start time.",
    // src/components/manager-time-corrections.tsx:74
    thatDidnTGoThroughRefreshAndTryAgain: "That didn’t go through. Refresh and try again.",
    // src/components/manager-time-corrections.tsx:114
    countWaitingFixesYourTeamAskedForOriginalTimesAre: "{count} waiting · Fixes your team asked for. Original times are always kept. Times in {timeZone}.",
    // src/components/manager-time-corrections.tsx:114
    fixesYourTeamAskedForOriginalTimesAreAlwaysKept: "Fixes your team asked for. Original times are always kept. Times in {timeZone}.",
    // src/components/manager-time-corrections.tsx:115
    timeCorrections: "Time corrections",
    // src/components/manager-time-corrections.tsx:121
    correctionRequests: "Correction requests",
    // src/components/manager-time-corrections.tsx:122
    fixesToPastClockTimesWaitHereForYourDecision: "Fixes to past clock times wait here for your decision. The original Clocker record is kept.",
    // src/components/manager-time-corrections.tsx:127
    retrySameDecision: "Retry same decision",
    // src/components/manager-time-corrections.tsx:128
    loadingCorrectionRequests: "Loading correction requests",
    // src/components/manager-time-corrections.tsx:128
    correctionRequestsUnavailableOffline: "Correction requests unavailable offline",
    // src/components/manager-time-corrections.tsx:128
    reconnectingToCorrectionRequests: "Reconnecting to correction requests",
    // src/components/manager-time-corrections.tsx:128
    correctionRequestsUnavailable: "Correction requests unavailable",
    // src/components/manager-time-corrections.tsx:128
    correctionAccessEnded: "Correction access ended",
    // src/components/manager-time-corrections.tsx:128
    youDonTHaveAccessToTimeCorrections: "You don’t have access to time corrections",
    // src/components/manager-time-corrections.tsx:128
    updatesPaused: "Updates paused",
    // src/components/manager-time-corrections.tsx:128
    yourAccessChangedSignInAgainToReviewCorrections: "Your access changed. Sign in again to review corrections.",
    // src/components/manager-time-corrections.tsx:128
    askTheOwnerIfYouNeedIt: "Ask the Owner if you need it.",
    // src/components/manager-time-corrections.tsx:128
    correctionsDidnTLoadRefreshToTryAgain: "Corrections didn’t load. Refresh to try again.",
    // src/components/manager-time-corrections.tsx:144
    approvingChangesTheTimecardTheOriginalClockTimesStayIn: "Approving changes the timecard; the original clock times stay in the history",
    // src/components/manager-time-corrections.tsx:144
    approvedMissingTime: "Approved missing time",
    // src/components/manager-time-corrections.tsx:144
    recorded: "Recorded",
    // src/components/manager-time-corrections.tsx:146
    theTimecardChangedAfterThisRequestCheckTheCurrentTimes: "The timecard changed after this request. Check the current times before deciding.",
    // src/components/manager-time-corrections.tsx:147
    theirReason: "Their reason",
    // src/components/manager-time-corrections.tsx:148
    requestedByRequestedByNameForThisEmployee: "Requested by {requestedByName} for this employee.",
    // src/components/manager-time-corrections.tsx:153
    nothingToFix: "Nothing to fix",
    // src/components/manager-time-corrections.tsx:153
    whenSomeoneAsksToFixATimeItShowsUp: "When someone asks to fix a time, it shows up here.",
  },
  es: {
    // src/components/manager-time-corrections.tsx:27
    weCouldnTConfirmYourDecisionTryAgainItWon: "No pudimos confirmar tu decisión. Inténtalo de nuevo; no se aplicará dos veces.",
    // src/components/manager-time-corrections.tsx:28
    correctionApprovedTheOriginalRecordedPunchRemainsUnchanged: "Corrección aprobada. El ponche original registrado no cambia.",
    // src/components/manager-time-corrections.tsx:29
    correctionDeclinedTheOriginalRecordedPunchRemainsUnchanged: "Corrección rechazada. El ponche original registrado no cambia.",
    // src/components/manager-time-corrections.tsx:38
    correctionApproved: "Corrección aprobada",
    // src/components/manager-time-corrections.tsx:38
    nothingElseIsWaiting: "No hay nada más en espera.",
    // src/components/manager-time-corrections.tsx:38
    theTimecardShowsTheNewTimesTheOriginalClockTimes: "La tarjeta de tiempo muestra las horas nuevas. Las horas originales del reloj quedan en su historial.",
    // src/components/manager-time-corrections.tsx:39
    correctionDeclined: "Corrección rechazada",
    // src/components/manager-time-corrections.tsx:39
    theTimecardKeepsItsRecordedTimes: "La tarjeta de tiempo conserva sus horas registradas.",
    // src/components/manager-time-corrections.tsx:47
    declineTheCorrectionForName: "¿Rechazar la corrección de {name}?",
    // src/components/manager-time-corrections.tsx:48
    keepTheCorrectionRequestForName: "Conservar la solicitud de corrección de {name}",
    // src/components/manager-time-corrections.tsx:48
    declineCorrectionForName: "Rechazar la corrección de {name}",
    // src/components/manager-time-corrections.tsx:50
    decline: "Rechazar",
    // src/components/manager-time-corrections.tsx:51
    approveCorrectionForName: "Aprobar la corrección de {name}",
    // src/components/manager-time-corrections.tsx:51
    approve: "Aprobar",
    // src/components/manager-time-corrections.tsx:55
    missingTime: "Tiempo sin registrar",
    // src/components/manager-time-corrections.tsx:56
    breaknameBreak: "Descanso: {breakName}",
    // src/components/manager-time-corrections.tsx:56
    recordedBreak: "Descanso registrado",
    // src/components/manager-time-corrections.tsx:64
    thisRequestChangedWhileYouWereReviewingItRefreshTo: "Esta solicitud cambió mientras la revisabas. Actualiza para ver lo más reciente.",
    // src/components/manager-time-corrections.tsx:67
    thisPeriodIsFinalizedReopenItInTimecardsBeforeReviewing: "Este período está finalizado. Reábrelo en Tarjetas de tiempo antes de revisar esta corrección.",
    // src/components/manager-time-corrections.tsx:68
    independentReviewRequired: "Otra persona con permiso de revisión debe decidir esta solicitud.",
    // src/components/manager-time-corrections.tsx:69
    theRecordedTimesChangedRefreshBeforeDeciding: "Las horas registradas cambiaron. Actualiza antes de decidir.",
    // src/components/manager-time-corrections.tsx:70
    theseTimesOverlapAnotherEntry: "Estas horas se solapan con otra entrada.",
    // src/components/manager-time-corrections.tsx:71
    thisPersonIsStillClockedInCorrectItAfterThey: "Esta persona sigue en turno. Corrígelo después de que marque salida.",
    // src/components/manager-time-corrections.tsx:72
    theEndTimeMustBeAfterTheStartTime: "La hora de salida tiene que ser después de la hora de entrada.",
    // src/components/manager-time-corrections.tsx:74
    thatDidnTGoThroughRefreshAndTryAgain: "No se completó. Actualiza e inténtalo de nuevo.",
    // src/components/manager-time-corrections.tsx:114
    countWaitingFixesYourTeamAskedForOriginalTimesAre: "{count} en espera · Correcciones que pidió tu equipo. Se conservan las horas originales. Horario de {timeZone}.",
    // src/components/manager-time-corrections.tsx:114
    fixesYourTeamAskedForOriginalTimesAreAlwaysKept: "Correcciones que pidió tu equipo. Se conservan las horas originales. Horario de {timeZone}.",
    // src/components/manager-time-corrections.tsx:115
    timeCorrections: "Correcciones de tiempo",
    // src/components/manager-time-corrections.tsx:121
    correctionRequests: "Solicitudes de corrección",
    // src/components/manager-time-corrections.tsx:122
    fixesToPastClockTimesWaitHereForYourDecision: "Las correcciones de horas pasadas esperan aquí tu decisión. El registro original del Clocker se guarda.",
    // src/components/manager-time-corrections.tsx:127
    retrySameDecision: "Reintentar la misma decisión",
    // src/components/manager-time-corrections.tsx:128
    loadingCorrectionRequests: "Cargando solicitudes de corrección",
    // src/components/manager-time-corrections.tsx:128
    correctionRequestsUnavailableOffline: "Solicitudes de corrección no disponibles sin conexión",
    // src/components/manager-time-corrections.tsx:128
    reconnectingToCorrectionRequests: "Volviendo a conectar con las solicitudes de corrección",
    // src/components/manager-time-corrections.tsx:128
    correctionRequestsUnavailable: "Solicitudes de corrección no disponibles",
    // src/components/manager-time-corrections.tsx:128
    correctionAccessEnded: "Terminó tu acceso a las correcciones",
    // src/components/manager-time-corrections.tsx:128
    youDonTHaveAccessToTimeCorrections: "No tienes acceso a las correcciones de tiempo",
    // src/components/manager-time-corrections.tsx:128
    updatesPaused: "Actualizaciones en pausa",
    // src/components/manager-time-corrections.tsx:128
    yourAccessChangedSignInAgainToReviewCorrections: "Tu acceso cambió. Inicia sesión otra vez para revisar correcciones.",
    // src/components/manager-time-corrections.tsx:128
    askTheOwnerIfYouNeedIt: "Pídeselo al dueño si lo necesitas.",
    // src/components/manager-time-corrections.tsx:128
    correctionsDidnTLoadRefreshToTryAgain: "No pudimos cargar las correcciones. Actualiza para intentarlo de nuevo.",
    // src/components/manager-time-corrections.tsx:144
    approvingChangesTheTimecardTheOriginalClockTimesStayIn: "Al aprobar, cambia la tarjeta de tiempo; las horas originales del reloj quedan en el historial",
    // src/components/manager-time-corrections.tsx:144
    approvedMissingTime: "Tiempo sin registrar aprobado",
    // src/components/manager-time-corrections.tsx:144
    recorded: "Registrado",
    // src/components/manager-time-corrections.tsx:146
    theTimecardChangedAfterThisRequestCheckTheCurrentTimes: "La tarjeta de tiempo cambió después de esta solicitud. Revisa las horas actuales antes de decidir.",
    // src/components/manager-time-corrections.tsx:147
    theirReason: "Su razón",
    // src/components/manager-time-corrections.tsx:148
    requestedByRequestedByNameForThisEmployee: "Pedida por {requestedByName} para este empleado.",
    // src/components/manager-time-corrections.tsx:153
    nothingToFix: "Nada que corregir",
    // src/components/manager-time-corrections.tsx:153
    whenSomeoneAsksToFixATimeItShowsUp: "Cuando alguien pida corregir una hora, aparecerá aquí.",
  },
} as const;

/* Signed-in Spanish (Nov 23, 2026): the Time corrections queue (Owner and Manager) in English and Puerto Rico Spanish.
 * English is word for word what the queue said before. The Spanish follows docs/design/voice.md (tú, the glossary:
 * "Solicitud de corrección", "Ponche", "Tarjeta de tiempo", "Aprobar", "Rechazar") and reads the same as the
 * employee's side (employee-time-copy.ts) and the delegated form (delegated-time-correction-copy.ts). */
import type {PortalLang} from '@/lib/i18n/portal-lang';
import {timeZoneLabel} from '@/lib/time-zone-label';

const place = (timeZone: string) => timeZone.split('/').at(-1)?.replaceAll('_', ' ').trim();

const en = {
  // Notices after a decision (fixed sentences: the queue tells them apart by their English text).
  unknownNotice: 'We couldn’t confirm your decision. Try again; it won’t be applied twice.',
  approvedNotice: 'Correction approved. The original recorded punch remains unchanged.',
  rejectedNotice: 'Correction declined. The original recorded punch remains unchanged.',
  conflict: 'This request changed while you were reviewing it. Refresh to see the latest.',
  finalizedPeriod: 'This period is finalized. Reopen it in Timecards before reviewing this correction.',
  concernsYou: 'This correction changes your own hours.',
  submittedByYou: 'You submitted this correction.',
  selfReview: 'A different authorized reviewer must decide this request.',
  staleSource: 'The recorded times changed. Refresh before deciding.',
  overlap: 'These times overlap another entry.',
  liveState: 'This person is still clocked in. Correct it after they clock out.',
  endAfterStart: 'The end time must be after the start time.',
  failed: 'That didn’t go through. Refresh and try again.',
  // Results
  approvedTitle: 'Correction approved', declinedTitle: 'Correction declined', nothingElse: 'Nothing else is waiting.',
  approvedLine: 'The timecard shows the new times. The original clock times stay in its history.',
  declinedLine: 'The timecard keeps its recorded times.',
  // Decide
  askGroup: (name: string) => `Decline the correction for ${name}?`,
  keepLabel: (name: string) => `Keep the correction request for ${name}`,
  declineLabel: (name: string) => `Decline correction for ${name}`,
  approveLabel: (name: string) => `Approve correction for ${name}`,
  decline: 'Decline', approve: 'Approve',
  // Kinds
  missingTime: 'Missing time', namedBreak: (name: string) => name + ' break', recordedBreak: 'Recorded break',
  // Band and header
  waiting: (count: number) => `${count} waiting · `,
  bandNote: (zone: string) => `Fixes your team asked for. Original times are always kept. Times in ${timeZoneLabel(zone)}.`,
  title: 'Time corrections', heading: 'Correction requests',
  headerNote: 'Fixes to past clock times wait here for your decision. The original Clocker record is kept.',
  retry: 'Retry same decision',
  readRetry: 'Try again', readFailed: 'Corrections didn’t load.',
  // States
  modes: {
    loading: 'Loading correction requests', offline: 'Correction requests unavailable offline', reconnecting: 'Reconnecting to correction requests',
    unavailable: 'Correction requests unavailable', access_lost: 'Correction access ended', not_allowed: 'You don’t have access to time corrections', paused: 'Updates paused',
  },
  accessLostLine: 'Your access changed. Sign in again to review corrections.', notAllowedLine: 'Ask the Owner if you need it.',
  didntLoad: 'Corrections didn’t load. Refresh to try again.',
  // A request
  approvingNote: 'Approving changes the timecard; the original clock times stay in the history',
  approvedMissingTime: 'Approved missing time', recorded: 'Recorded',
  baseChanged: 'The timecard changed after this request. Check the current times before deciding.',
  theirReason: 'Their reason', requestedBy: (name: string) => `Requested by ${name} for this employee.`,
  // Empty
  emptyTitle: 'Nothing to fix', emptyLine: 'When someone asks to fix a time, it shows up here.', goToTimecards: 'Go to Timecards',
};

const es: typeof en = {
  unknownNotice: copy.es.weCouldnTConfirmYourDecisionTryAgainItWon,
  approvedNotice: copy.es.correctionApprovedTheOriginalRecordedPunchRemainsUnchanged,
  rejectedNotice: copy.es.correctionDeclinedTheOriginalRecordedPunchRemainsUnchanged,
  conflict: copy.es.thisRequestChangedWhileYouWereReviewingItRefreshTo,
  finalizedPeriod: copy.es.thisPeriodIsFinalizedReopenItInTimecardsBeforeReviewing,
  concernsYou: 'Esta corrección cambia tus propias horas.',
  submittedByYou: 'Tú enviaste esta corrección.',
  selfReview: copy.es.independentReviewRequired,
  staleSource: copy.es.theRecordedTimesChangedRefreshBeforeDeciding,
  overlap: copy.es.theseTimesOverlapAnotherEntry,
  liveState: copy.es.thisPersonIsStillClockedInCorrectItAfterThey,
  endAfterStart: copy.es.theEndTimeMustBeAfterTheStartTime,
  failed: copy.es.thatDidnTGoThroughRefreshAndTryAgain,
  approvedTitle: copy.es.correctionApproved, declinedTitle: copy.es.correctionDeclined, nothingElse: copy.es.nothingElseIsWaiting,
  approvedLine: copy.es.theTimecardShowsTheNewTimesTheOriginalClockTimes,
  declinedLine: copy.es.theTimecardKeepsItsRecordedTimes,
  askGroup: (name: string) => formatPortalCopy(copy.es.declineTheCorrectionForName, { name }),
  keepLabel: (name: string) => formatPortalCopy(copy.es.keepTheCorrectionRequestForName, { name }),
  declineLabel: (name: string) => formatPortalCopy(copy.es.declineCorrectionForName, { name }),
  approveLabel: (name: string) => formatPortalCopy(copy.es.approveCorrectionForName, { name }),
  decline: copy.es.decline, approve: copy.es.approve,
  missingTime: copy.es.missingTime, namedBreak: (name: string) => 'Descanso: ' + name, recordedBreak: copy.es.recordedBreak,
  waiting: (count: number) => `${count} en espera · `,
  bandNote: (zone: string) => formatPortalCopy(copy.es.fixesYourTeamAskedForOriginalTimesAreAlwaysKept, { timeZone: place(zone) || zone }),
  title: copy.es.timeCorrections, heading: copy.es.correctionRequests,
  headerNote: copy.es.fixesToPastClockTimesWaitHereForYourDecision,
  retry: copy.es.retrySameDecision,
  readRetry: 'Intentar de nuevo', readFailed: 'No pudimos cargar las correcciones.',
  modes: {
    loading: copy.es.loadingCorrectionRequests, offline: copy.es.correctionRequestsUnavailableOffline, reconnecting: copy.es.reconnectingToCorrectionRequests,
    unavailable: copy.es.correctionRequestsUnavailable, access_lost: copy.es.correctionAccessEnded, not_allowed: copy.es.youDonTHaveAccessToTimeCorrections, paused: copy.es.updatesPaused,
  },
  accessLostLine: copy.es.yourAccessChangedSignInAgainToReviewCorrections, notAllowedLine: copy.es.askTheOwnerIfYouNeedIt,
  didntLoad: copy.es.correctionsDidnTLoadRefreshToTryAgain,
  approvingNote: copy.es.approvingChangesTheTimecardTheOriginalClockTimesStayIn,
  approvedMissingTime: copy.es.approvedMissingTime, recorded: copy.es.recorded,
  baseChanged: copy.es.theTimecardChangedAfterThisRequestCheckTheCurrentTimes,
  theirReason: copy.es.theirReason, requestedBy: (name: string) => formatPortalCopy(copy.es.requestedByRequestedByNameForThisEmployee, { requestedByName: name }),
  emptyTitle: copy.es.nothingToFix, emptyLine: copy.es.whenSomeoneAsksToFixATimeItShowsUp, goToTimecards: 'Ir a Tarjetas de tiempo',
};

export type ManagerTimeCorrectionsCopy = typeof en;
export const MANAGER_TIME_CORRECTIONS_COPY: Record<PortalLang, ManagerTimeCorrectionsCopy> = {en, es};
export const managerTimeCorrectionsCopy = (lang: PortalLang = 'en'): ManagerTimeCorrectionsCopy => MANAGER_TIME_CORRECTIONS_COPY[lang];

/** A notice the queue keeps in English (its fixed sentences are compared by text) said in the person's language. */
export function noticeIn(notice: string, lang: PortalLang): string {
  if (lang === 'en') return notice;
  const key = (Object.keys(en) as (keyof typeof en)[]).find(k => en[k] === notice);
  const said = key ? es[key] : undefined;
  return typeof said === 'string' ? said : notice;
}
