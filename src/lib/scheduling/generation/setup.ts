import type { LocationSetupIssueCode } from '../location-readiness';
export type GenerationSetupException = {
  locationName: string;
  issues: { message: string; href?: string; label?: string }[];
};
// Finite allowlist: never forward messages/details from source, candidates or leave.
// Location/workspace configuration is Owner-only; Managers receive useful guidance.
type SetupGuidance = Record<LocationSetupIssueCode, GenerationSetupException['issues'][number]>;
const setupGuidance: SetupGuidance = {
  WORKSPACE_INACTIVE: { message: 'The workspace is inactive. Ask an Owner to review workspace settings.' },
  LOCATION_INACTIVE: { message: 'The location is inactive or unavailable. Ask an Owner to review location settings.' },
  STAFFING_NOT_CONFIGURED: { message: 'Configure minimum staffing and choose a designated Lead rule.', href: '/app/schedule/settings', label: 'Scheduling rules' },
  COVERAGE_NOT_CONFIGURED: { message: 'Configure at least one valid coverage period.', href: '/app/schedule/settings', label: 'Scheduling rules' },
  POSITION_REQUIREMENT_INVALID: { message: 'A coverage position requirement needs an active position and a valid quantity.', href: '/app/schedule/settings', label: 'Scheduling rules' },
  NO_ELIGIBLE_EMPLOYEES: { message: 'Assign at least one active employee as eligible for this location.', href: '/app/employees', label: 'Employee eligibility' },
};
/* The same finite guidance in Puerto Rico Spanish (docs/design/voice.md: tú, "dueño", "localidad"), so a Spanish
 * portal never shows the English lines. Same codes, order and links; only the words change. */
const setupGuidanceEs: SetupGuidance = {
  WORKSPACE_INACTIVE: { message: 'La empresa está inactiva. Pide a un dueño que revise la configuración de la empresa.' },
  LOCATION_INACTIVE: { message: 'La localidad está inactiva o no está disponible. Pide a un dueño que revise la configuración de localidades.' },
  STAFFING_NOT_CONFIGURED: { message: 'Configura el personal mínimo y elige la regla de líder asignado.', href: '/app/schedule/settings', label: 'Reglas del horario' },
  COVERAGE_NOT_CONFIGURED: { message: 'Configura al menos un período de cobertura válido.', href: '/app/schedule/settings', label: 'Reglas del horario' },
  POSITION_REQUIREMENT_INVALID: { message: 'Un requisito de puesto en la cobertura necesita un puesto activo y una cantidad válida.', href: '/app/schedule/settings', label: 'Reglas del horario' },
  NO_ELIGIBLE_EMPLOYEES: { message: 'Asigna al menos un empleado activo que pueda trabajar en esta localidad.', href: '/app/employees', label: 'Quién puede trabajar aquí' },
};
export function projectGenerationSetup(
  excluded: { locationId: string; issues: { code: string }[] }[],
  locations: { id: string; shortName: string }[],
  lang: 'en' | 'es' = 'en',
): GenerationSetupException[] {
  const guidance = lang === 'es' ? setupGuidanceEs : setupGuidance;
  return excluded.map(location => {
    const codes = new Set(location.issues.map(issue => issue.code));
    const issues = (Object.keys(guidance) as LocationSetupIssueCode[])
      .filter(code => codes.has(code)).map(code => ({ ...guidance[code] }));
    return { locationName: locations.find(l => l.id === location.locationId)?.shortName || (lang === 'es' ? 'Localidad no disponible' : 'Location unavailable'),
      issues: issues.length ? issues : [lang === 'es'
        ? { message: 'Revisa la configuración del horario de esta localidad.', href: '/app/schedule/settings', label: 'Reglas del horario' }
        : { message: 'Review this location’s scheduling setup.', href: '/app/schedule/settings', label: 'Scheduling rules' }] };
  });
}
