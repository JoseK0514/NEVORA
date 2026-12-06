export const copy = {
  en: {
    // src/components/employee-requests-corp.tsx:25
    allDayOne: "{range} · All day",
    // src/components/employee-requests-corp.tsx:25
    daysOther: "{range} · {days} days",
    // src/components/employee-requests-corp.tsx:31
    withdrawn: "Withdrawn",
    // src/components/employee-requests-corp.tsx:36
    waitingOnTeammate: "Waiting on teammate",
    // src/components/employee-requests-corp.tsx:39
    waitingCover: "Waiting for cover",
    // src/components/employee-requests-corp.tsx:30, src/components/employee-requests-corp.tsx:40
    approved: "Approved",
    // src/components/employee-requests-corp.tsx:40
    completed: "Completed",
    // src/components/employee-requests-corp.tsx:31, src/components/employee-requests-corp.tsx:41
    declined: "Declined",
    // src/components/employee-requests-corp.tsx:42
    recorded: "Recorded",
    // src/components/employee-requests-corp.tsx:31, src/components/employee-requests-corp.tsx:43
    openCheck: "Open to check",
    // src/components/employee-requests-corp.tsx:43
    cancelled: "Cancelled",
    // src/components/employee-requests-corp.tsx:43
    expired: "Expired",
    // src/components/employee-requests-corp.tsx:67
    subtitle: "Time off and shift changes you’ve sent",
    // src/components/employee-requests-corp.tsx:67
    subtitle2: "Time off you’ve asked for",
    // src/components/employee-requests-corp.tsx:67
    subtitle3: "Shift changes you’ve sent",
    // src/components/employee-requests-corp.tsx:91, src/components/employee-requests-corp.tsx:94
    requests: "Requests",
    // src/components/employee-requests-corp.tsx:94
    requestTimeOff: "Request time off",
    // src/components/employee-requests-corp.tsx:30, src/components/employee-requests-corp.tsx:38, src/components/employee-requests-corp.tsx:50, src/components/employee-requests-corp.tsx:96
    waiting: "Waiting",
    // src/components/employee-requests-corp.tsx:96
    waitingForManager: "Waiting for your manager",
    // src/components/employee-requests-corp.tsx:98
    nothingWaiting: "Nothing waiting right now.",
    // src/components/employee-requests-corp.tsx:100
    decided: "Decided",
    // src/components/employee-requests-corp.tsx:100
    seeAllDecidedRequests: "See all decided requests",
    // src/components/employee-requests-corp.tsx:100
    seeAll: "See all",
  },
  es: {
    // src/components/employee-requests-corp.tsx:25
    allDayOne: "{range} · Todo el día",
    // src/components/employee-requests-corp.tsx:25
    daysOther: "{range} · {days} días",
    // src/components/employee-requests-corp.tsx:31
    withdrawn: "Retirada",
    // src/components/employee-requests-corp.tsx:36
    waitingOnTeammate: "Esperando a tu compañero",
    // src/components/employee-requests-corp.tsx:39
    waitingCover: "Esperando quien cubra",
    // src/components/employee-requests-corp.tsx:30, src/components/employee-requests-corp.tsx:40
    approved: "Aprobada",
    // src/components/employee-requests-corp.tsx:40
    completed: "Completada",
    // src/components/employee-requests-corp.tsx:31, src/components/employee-requests-corp.tsx:41
    declined: "Rechazada",
    // src/components/employee-requests-corp.tsx:42
    recorded: "Registrado",
    // src/components/employee-requests-corp.tsx:31, src/components/employee-requests-corp.tsx:43
    openCheck: "Ábrela para ver",
    // src/components/employee-requests-corp.tsx:43
    cancelled: "Cancelada",
    // src/components/employee-requests-corp.tsx:43
    expired: "Vencida",
    // src/components/employee-requests-corp.tsx:67
    subtitle: "Días libres y cambios de turno que enviaste",
    // src/components/employee-requests-corp.tsx:67
    subtitle2: "Días libres que pediste",
    // src/components/employee-requests-corp.tsx:67
    subtitle3: "Cambios de turno que enviaste",
    // src/components/employee-requests-corp.tsx:91, src/components/employee-requests-corp.tsx:94
    requests: "Solicitudes",
    // src/components/employee-requests-corp.tsx:94
    requestTimeOff: "Solicitar días libres",
    // src/components/employee-requests-corp.tsx:30, src/components/employee-requests-corp.tsx:38, src/components/employee-requests-corp.tsx:50, src/components/employee-requests-corp.tsx:96
    waiting: "En espera",
    // src/components/employee-requests-corp.tsx:96
    waitingForManager: "En espera de tu gerente",
    // src/components/employee-requests-corp.tsx:98
    nothingWaiting: "Nada en espera ahora.",
    // src/components/employee-requests-corp.tsx:100
    decided: "Decididas",
    // src/components/employee-requests-corp.tsx:100
    seeAllDecidedRequests: "Ver todas las solicitudes decididas",
    // src/components/employee-requests-corp.tsx:100
    seeAll: "Ver todos",
  },
} as const;

export const employeeRequestsCorpCopy = {
  en: {
    // employee-requests-corp.tsx:26
    allDay: 'All day',
    // employee-requests-corp.tsx:26
    daysOther: '{count} days',
    pill: {
      // employee-requests-corp.tsx:31
      waiting: 'Waiting',
      // employee-requests-corp.tsx:31
      approved: 'Approved',
      // employee-requests-corp.tsx:32
      declined: 'Declined',
      // employee-requests-corp.tsx:32
      withdrawn: 'Withdrawn',
      // employee-requests-corp.tsx:32
      openToCheck: 'Open to check',
      // employee-requests-corp.tsx:37
      waitingTeammate: 'Waiting on teammate',
      // employee-requests-corp.tsx:40
      waitingCover: 'Waiting for cover',
      // employee-requests-corp.tsx:41
      completed: 'Completed',
      // employee-requests-corp.tsx:43
      recorded: 'Recorded',
      // employee-requests-corp.tsx:44
      cancelled: 'Cancelled',
      // employee-requests-corp.tsx:44
      expired: 'Expired',
    },
    // employee-requests-corp.tsx:67
    subFirst: 'Track time off, shift changes, and time corrections.',
    subAll: 'Track your time off, shift changes, correction requests and agreed hours.',
    subClosed: 'New time-off and shift requests are turned off. You can still track earlier requests.',
    // employee-requests-corp.tsx:94
    requests: 'Requests',
    // employee-requests-corp.tsx:94
    requestTimeOff: 'Request time off',
    // employee-requests-corp.tsx:96
    waitingManager: 'Waiting for your manager',
    // employee-requests-corp.tsx:96
    waiting: 'Waiting',
    // employee-requests-corp.tsx:98
    nothingWaiting: 'Nothing waiting right now.',
    // employee-requests-corp.tsx:100
    decided: 'Decided',
    // employee-requests-corp.tsx:100
    seeAllDecided: 'See all decided requests',
    // employee-requests-corp.tsx:100
    seeAll: 'See all',
  },
  es: {
    allDay: 'Todo el día',
    daysOther: '{count} días',
    pill: {
      waiting: 'En espera',
      approved: 'Aprobada',
      declined: 'Rechazada',
      withdrawn: 'Retirada',
      openToCheck: 'Abrir para revisar',
      waitingTeammate: 'En espera de tu compañero',
      waitingCover: 'En espera de cobertura',
      completed: 'Completada',
      recorded: 'Registrada',
      cancelled: 'Cancelada',
      expired: 'Vencida',
    },
    subFirst: 'Consulta tus días libres, cambios de turno y correcciones de tiempo.',
    subAll: 'Consulta tus días libres, cambios de turno, solicitudes de corrección y horario acordado.',
    subClosed: 'Las solicitudes nuevas de días libres y cambios de turno están desactivadas. Puedes consultar tus solicitudes anteriores.',
    requests: 'Solicitudes',
    requestTimeOff: 'Pedir días libres',
    waitingManager: 'En espera de tu gerente',
    waiting: 'En espera',
    nothingWaiting: 'Nada en espera ahora.',
    decided: 'Decididas',
    seeAllDecided: 'Ver todas las solicitudes decididas',
    seeAll: 'Ver todas',
  },
} as const;
