/** The shipping workforce scope. The full profile remains available for the larger release's test fixtures. */
export function firstReleaseEnabled() {
  return process.env.NEXT_PUBLIC_NEVORA_RELEASE_PROFILE === "first";
}

const deferredPaths = [
  "/app/ai-manager", "/app/billing", "/app/reports", "/app/updates", "/app/exchange/open-shifts",
  "/app/schedule/shift-requests", "/app/availability/agreement", "/app/requests/agreements",
  "/app/payroll", "/app/my-pay", "/app/payroll-export/paid-time", "/app/profile/device-alerts",
  "/app/settings/activity", "/app/settings/branding", "/app/settings/features", "/app/settings/payroll",
  "/app/settings/clocker/photos", "/app/settings/time-off/accrual",
  "/app/employees/memos", "/app/profile/memos",
  "/onboarding", "/pages/plans", "/pages/nevora-billing", "/pages/nevora-billing-return",
  "/pages/es-facturacion", "/pages/es-pago",
  "/api/billing", "/api/commerce", "/api/conversations", "/api/owner/advisor", "/api/manager/advisor",
  "/api/reports", "/api/payroll", "/api/period-close", "/api/open-shifts",
  "/api/employee/scheduling-restrictions", "/api/manager/scheduling-restrictions",
  "/api/employee/communications", "/api/manager/communications", "/api/manager/reminders",
  "/api/mobile/v1/notifications", "/app/api/push", "/api/compensation", "/api/employee-memos",
  "/api/workforce/pto-accrual-receipts", "/api/workforce/pto-accrual", "/api/staff-tasks",
  "/api/owner/activity", "/api/clocker/photos",
  "/api/onboarding/registrations", "/api/onboarding/verification",
] as const;

/** Exact path boundaries preserve the adjacent time export and employee notification routes. */
export function firstReleasePathAvailable(path: string) {
  if (!firstReleaseEnabled()) return true;
  const pathname = path.split(/[?#]/, 1)[0].replace(/\/+$/, "");
  // An invited company owner still needs to set their initial password.
  if (pathname === "/onboarding/activate") return true;
  // Defer branding writes. The asset-by-ID route stays available for logo reads.
  if (pathname === "/api/workspace-presentation" || pathname === "/api/workspace-presentation/logo") return false;
  return !deferredPaths.some(prefix => pathname === prefix || pathname.startsWith(prefix + "/"))
    && !/^\/app\/employees\/[^/]+\/(?:pay|restrictions)(?:\/|$)/.test(pathname)
    && !/^\/api\/clocker\/(?:[^/]+\/)?(?:face-verification|photos)(?:\/|$)/.test(pathname);
}
