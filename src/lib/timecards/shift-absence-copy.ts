import {Temporal} from '@js-temporal/polyfill';
import {durationText} from '@/lib/duration-text';
import type {TimecardShiftOutcome} from './project';

export const shiftAbsenceCopy = {
  en: {
    view: 'View absence', close: 'Close', recordedNoticeAt: 'Notice received', readOnly: 'Recorded at finalization', open: 'Didn’t work', review: 'Review absence', notice: 'Did they let you know?', choose: 'Choose an answer',
    NONE: 'No notice received', RECEIVED: 'They gave notice', UNKNOWN: 'Not sure',
    noticeAt: 'When did they tell you? (optional)', reason: 'Reason', privateNote: 'Keep it brief. Leave out medical details.',
    load: 'Checking the shift…', unavailable: 'This shift couldn’t be checked. Refresh the timecard and try again.',
    check_time: 'This shift has time or a correction to check. Review it before recording an absence.',
    leave_changed: 'The approved leave changed. Refresh the timecard and check the request.',
    report_waiting: 'A can’t-work request is waiting. Review that request first.',
    finalized: 'This period is finalized. Reopen it before changing the absence.',
    conflict: 'This shift changed. Refresh the timecard and check it again.',
    uncertain: 'The save couldn’t be confirmed. Check the same save before trying again.',
    badTime: 'Enter a notice time that has already passed.',
    saved: 'Absence saved.', undone: 'Absence undone.', linked: 'Approved leave linked.',
    undo: 'Undo absence', edit: 'Save changes', save: 'Save absence', cancel: 'Cancel',
    saving: 'Saving…', retry: 'Check if it saved', refresh: 'Refresh timecard',
    link: 'Link approved leave', saveLinked: 'Save linked leave', approved: 'Approved leave', selectLeave: 'Choose approved leave',
    requests: 'Open time-off requests', noLeave: 'No approved Sick or Vacation request covers this shift.',
    SICK: 'Sick leave', VACATION: 'Vacation',
    confirmed: 'Didn’t work', noShow: 'No call, no show', attendance: 'Attendance',
    leaveConflict: 'The linked leave changed.', workConflict: 'Worked time arrived after the absence was saved.',
    reviewStatus: 'Attendance needs review', employeeNext: 'If this looks wrong, contact your Owner.',
    recorded: (scheduled: string) => '0 h worked · '+scheduled+' scheduled',
  },
  es: {
    view: 'Ver ausencia', close: 'Cerrar', recordedNoticeAt: 'Aviso recibido', readOnly: 'Registrado al finalizar', open: 'No trabajó', review: 'Revisar ausencia', notice: '¿Avisó que iba a faltar?', choose: 'Elige una respuesta',
    NONE: 'No avisó', RECEIVED: 'Sí, avisó', UNKNOWN: 'No sé',
    noticeAt: '¿Cuándo avisó? (opcional)', reason: 'Motivo', privateNote: 'Escribe un motivo breve, sin detalles médicos.',
    load: 'Verificando el turno…', unavailable: 'No se pudo verificar el turno. Actualiza la tarjeta e inténtalo de nuevo.',
    check_time: 'Hay horas o una corrección pendiente. Revísalas antes de registrar la ausencia.',
    leave_changed: 'Los días libres aprobados cambiaron. Actualiza la tarjeta y revisa la solicitud.',
    report_waiting: 'Hay una solicitud de no puedo trabajar pendiente. Revísala primero.',
    finalized: 'Este período está finalizado. Reábrelo para cambiar la ausencia.',
    conflict: 'El turno cambió. Actualiza la tarjeta y revísalo de nuevo.',
    uncertain: 'No pudimos confirmar el cambio. Verifica si se guardó antes de intentar de nuevo.',
    badTime: 'Ingresa una hora de aviso que ya haya pasado.',
    saved: 'Ausencia registrada.', undone: 'Ausencia revertida.', linked: 'Días libres vinculados.',
    undo: 'Revertir ausencia', edit: 'Guardar cambios', save: 'Guardar ausencia', cancel: 'Cancelar',
    saving: 'Guardando…', retry: 'Verificar si se guardó', refresh: 'Actualizar tarjeta',
    link: 'Vincular días libres', saveLinked: 'Guardar vínculo', approved: 'Días libres aprobados', selectLeave: 'Elige los días libres aprobados',
    requests: 'Abrir solicitudes de días libres', noLeave: 'Ninguna solicitud aprobada por enfermedad o vacaciones cubre el turno.',
    SICK: 'Licencia por enfermedad', VACATION: 'Vacaciones',
    confirmed: 'No trabajó', noShow: 'Faltó sin avisar', attendance: 'Asistencia',
    leaveConflict: 'Los días libres vinculados cambiaron.', workConflict: 'Se registraron horas después de guardar la ausencia.',
    reviewStatus: 'Asistencia en revisión', employeeNext: 'Si hay un error, comunícate con el dueño.',
    recorded: (scheduled: string) => '0 h trabajadas · '+scheduled+' programadas',
  },
} as const;

export function absenceStatusText(shift: TimecardShiftOutcome, lang: 'en'|'es', owner = false) {
  const copy = shiftAbsenceCopy[lang];
  if (!shift.attendance || shift.attendance.conflict) return copy.reviewStatus;
  if (shift.attendance.leaveType) return copy[shift.attendance.leaveType];
  return owner && shift.attendance.noNotice ? copy.noShow : copy.confirmed;
}

export function scheduledAbsenceDuration(startAt: string, endAt: string) {
  const seconds = Temporal.Instant.from(startAt).until(Temporal.Instant.from(endAt)).total('seconds');
  return durationText(Math.round(seconds/60));
}
