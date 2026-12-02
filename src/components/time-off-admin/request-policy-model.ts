import { isValidIsoDate } from '@/lib/date-utils';

export const requestPolicyCopy = {
  en: {
    label: 'Paid time', unpaid: 'No paid-time balance', loading: 'Checking paid time…',
    signedOut: 'Your session ended. Sign in again to check paid time.', signIn: 'Sign in again',
    denied: 'Paid time is not available with your current access. Ask an Owner to check your access.',
    unchecked: 'Selected policy not checked',
    failed: 'Paid time could not be checked. Try again before choosing a policy.', retry: 'Try again',
    none: 'Your workplace doesn’t track paid time off in NEVORA, so ask your manager if this time is paid.',
    empty: 'No paid-time policies are available.', available: 'Available now', charge: 'Requested charge', after: 'Balance if approved',
    calendar: 'Every calendar day in the range counts, including weekends and holidays.',
    checkedOn: 'Balance checked on', pending: 'Pending requests do not reserve time. The balance is checked again on approval.',
    insufficient: 'The current balance is too low to approve this request. Ask an Owner to review the balance.',
    chooseDates: 'Choose dates to see the requested charge.', changed: 'This policy is no longer available. Choose again.',
    paid: 'Paid time', owner: 'An Owner must review this request.',
    deducted: 'Deducted on approval', restored: 'Returned to balance', noCharge: 'No paid-time balance is charged.',
  },
  es: {
    label: 'Días libres pagados', unpaid: 'Sin usar un balance pagado', loading: 'Verificando días libres pagados…',
    signedOut: 'Tu sesión terminó. Inicia sesión de nuevo para verificar tus días libres pagados.', signIn: 'Iniciar sesión de nuevo',
    denied: 'Tu acceso actual no permite ver los días libres pagados. Pide al dueño que revise tu acceso.',
    unchecked: 'Política seleccionada sin verificar',
    failed: 'No pudimos verificar los días libres pagados. Inténtalo de nuevo antes de elegir una política.', retry: 'Intentar de nuevo',
    none: 'Tu trabajo no registra días libres pagados en NEVORA, así que pregúntale a tu gerente si te pagan este tiempo.',
    empty: 'No hay políticas de días libres pagados disponibles.', available: 'Disponible ahora', charge: 'Descuento solicitado', after: 'Balance si se aprueba',
    calendar: 'Cuenta cada día calendario del período, incluidos fines de semana y feriados.',
    checkedOn: 'Balance consultado el', pending: 'Las solicitudes pendientes no reservan tiempo. El balance se verifica de nuevo al aprobar.',
    insufficient: 'El balance actual no alcanza para aprobar esta solicitud. Pide al dueño que revise el balance.',
    chooseDates: 'Elige las fechas para ver el descuento solicitado.', changed: 'Esta política ya no está disponible. Elige otra.',
    paid: 'Días libres pagados', owner: 'Un dueño debe revisar esta solicitud.',
    deducted: 'Descontado al aprobar', restored: 'Devuelto al balance', noCharge: 'No se descuenta de un balance pagado.',
  },
} as const;

/** Display-only estimate of the existing SQL capture rule; the server calculates and freezes the actual charge. */
export function requestedPaidMinutes(dates: { startDate: string; endDate: string; partial: boolean; startTime: string; endTime: string }, fullDayMinutes: number): number | null {
  if (!isValidIsoDate(dates.startDate) || !Number.isInteger(fullDayMinutes) || fullDayMinutes < 1 || fullDayMinutes > 1440) return null;
  let minutes: number;
  if (dates.partial) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(dates.startTime) || !/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(dates.endTime)) return null;
    const clock = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
    minutes = clock(dates.endTime) - clock(dates.startTime);
  } else {
    if (!isValidIsoDate(dates.endDate) || dates.endDate < dates.startDate) return null;
    minutes = ((Date.parse(`${dates.endDate}T00:00:00Z`) - Date.parse(`${dates.startDate}T00:00:00Z`)) / 86400000 + 1) * fullDayMinutes;
  }
  return Number.isSafeInteger(minutes) && minutes > 0 && minutes <= 525600 ? minutes : null;
}

