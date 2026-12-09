import {readFeatureFlags} from '../../lib/feature-flags';
import "./portal-design-system.css";
import "./portal-refinement.css";
import "./portal-gusto.css";
import "./portal-desktop.css";
import "./portal-motion.css";
import "@/components/kit/kit.css";
import "./portal-premium.css";
// One stylesheet per parallel session (Oct 19), loaded after the shared premium layer.
import "./premium-profile.css";
import "./premium-wave-a.css";
import "./premium-wave-b.css";
import "./premium-wave-c.css";
import "./premium-desktop.css";
// Clean Manager and Owner app (v3): loaded last, scoped to those roles by the shell's data-nv-clean.
import "./premium-clean-manager.css";
import "./clean-manager/schedule.css";
import "./clean-manager/timecards.css";
import "./clean-manager/insights.css";
import "./clean-manager/updates.css";
import "./clean-manager/notifications.css";
// Review B1 (NV-233): employee-style.css (data-nv-e5, retired) is no longer loaded here; only ui-preview/signature keeps it.
// Quiet (v4, Jose approved Oct 23): the Owner and Manager phone shell. Loaded last.
import "./quiet-shell.css";
// Corporate (Release 1, approved Oct 26): the Owner and Manager phone header and tab bar. Loaded last.
import "./corp-shell.css";
import "./corp-quiet-bridge.css";
import "./corp-employee-bridge.css";
import "@/components/employee-mobile/mobile.css";
import "@/components/employee-mobile/requests.css";
import "@/components/employee-mobile/exchange.css";
import "@/components/employee-mobile/creation.css";
import "@/components/employee-mobile/planning.css";
import "@/components/employee-mobile/hours.css";
import "@/components/employee-mobile/messages.css";
// Direction B (Jose approved Nov 5, 2026): the Owner and Manager phone header and tab bar over the teal hero. Loaded last.
import "./owner-b-shell.css";
// Direction B on every other Owner and Manager phone page (the corporate and Quiet kits). Loaded last.
import "./owner-b-pages.css";
import "@/components/employee-b/employee-b.css";
// Direction B on desktop (Owner and Manager, 1024px and wider). Last, so it wins over every older layer.
import "./owner-b-desktop.css";
// Employee desktop, Direction B (Jose approved Nov 8, 2026): the Employee screens on desktop. After the desktop layer.
import "./employee-b-desktop.css";
// Review B1 (Nov 10, 2026): shared Direction B foundation fixes (focus, targets, press, disabled, contrast). Loaded last.
import "./b-foundation.css";
// Phase 3 (Nov 15, 2026): one Direction B sheet per Owner and Manager area. After the foundation, so an area rule wins.
import "./owner-b-home.css";
import "./owner-b-schedule.css";
import "./owner-b-time-pay.css";
import "./owner-b-requests.css";
import "./owner-b-settings.css";
// Nov 17, 2026: one Direction B sheet per feature item (U01, U02, U03 with U09, U10).
import "./b-restrictions.css";
import "./b-wages.css";
import "./b-workforce.css";
import "./b-payroll-import.css";
import "./b-reminders.css";
import "./b-review-details.css";
// Review 30 (Nov 18, 2026): the 30-day phase screens (Edit employee's band, the date fields, Christmas bonus hours, Shift
// matching, the attendance review). After the area and feature sheets.
import "./b-thirty-day.css";
import "./b-sheet-heads.css";
// Phase 4 (Nov 17, 2026): the Employee and Lead screens, one sheet per group of screens.
import "./employee-b-work.css";
import "./employee-b-account.css";
// Phase 7 (Nov 17, 2026): motion (overlays and press), finishing moments, loading shimmer. Loaded last.
import "./b-motion.css";
import "./b-moments.css";
import "./b-shimmer.css";
import {communicationAuthority} from "@/lib/communications/service.server";
import {cookies, headers} from "next/headers";
import {createHash} from "node:crypto";
import {employeeViewAuthority} from "@/lib/employee-view-authority.server";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { AppShell } from "@/components/app-shell";
import { BEntrance } from "@/components/b-entrance";
import { BandLightClock } from "@/components/band-light";
import { LeaveStaffingProvider } from "@/components/leave-staffing/use-leave-staffing";
import { NevoraFailureNotice } from "@/components/leave-staffing/failure-notice";
import { readNotificationConfig } from "@/lib/notifications/config";
import { getWorkspace } from "@/lib/data/workspaces";
import { requireSession, requireSessionMutationProof } from "@/lib/auth/session";
import { payrollFeatureEnabled, readPayrollCapabilities } from '@/lib/payroll/service';
import { currentBrand } from "@/lib/workspace-presentation/current.server";
import { wordPreset } from "@/lib/workspace-presentation/words";
import {readOperationalAuthority} from '@/lib/company-access/operational-scope.server';
import {readNativeRegistrationConfig} from '@/lib/native-push/config';
import { PasskeyOffer } from "@/components/passkeys/passkey-offer";
import {nativePlatform, nativeRoleSupported} from '@/lib/native-shell/context';
import {UnsupportedNativeRole} from '@/components/native-shell/unsupported-role';
import {firstReleaseEnabled} from '@/lib/first-release';
import {commerceEnabled} from '@/lib/commerce/access';
import {isCommerceRecoveryRoute, RECOVERY_ROUTE_HEADER} from '@/lib/commerce/recovery-routes';
import {CommerceRecoveryBoundary} from '@/lib/commerce/recovery-boundary';
import { englishOnlyRelease } from '@/lib/i18n/release-language';
import {readPortalLanguage} from '@/lib/activation/language.server';
import {readSignedInLanguageFallback} from '@/lib/auth-lang.server';
import {PortalLangProvider} from '@/lib/i18n/portal-lang';

export const metadata: Metadata = {
  // Review fix (23/24 of 50): one title per page, so tab changes are announced and tabs are tellable apart.
  title: { template: "%s · NEVORA", default: "NEVORA" },
  manifest: "/fuel-portal.webmanifest",
  appleWebApp: { capable: true, title: "NEVORA" },
  icons: { apple: [{ url: "/icons/fuel-apple-180.png", sizes: "180x180", type: "image/png" }] },
};

/** Owner premium P2 (Oct 31): the browser chrome matches the corporate header, which is white for every company. */
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: "#FFFFFF" };
}

/**
 * Server entry for the authenticated shell. Derive role, operational scope and
 * feature capabilities from the current session rather than client preferences.
 * The shell key remounts client state when employee identity changes; private
 * readers also receive their own session-lifetime binding. `sheet` is Next's
 * parallel route slot for contextual shift-change reviews.
 */
export default async function PlatformLayout({ children, sheet }: { children: ReactNode; sheet: ReactNode }) {
  // Wave C ST-11: fetch Inter with the page, so the first visit doesn't paint in a fallback font and then rewrap.
  preload("/fonts/typeface/inter/variable.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  const session = await requireSession();
  const platform = nativePlatform((await headers()).get('user-agent'));
  const nativeApp = platform !== null;
  // Presentation qualification only. Every protected reader/command retains its
  // existing server authorization; this marker never grants account privileges.
  if (platform && !nativeRoleSupported(session.role)) {
    return <UnsupportedNativeRole platform={platform} firstRelease={firstReleaseEnabled()} lang={await readSignedInLanguageFallback()} />;
  }
  const recoveryEnabled = commerceEnabled();
  if (recoveryEnabled && isCommerceRecoveryRoute((await headers()).get(RECOVERY_ROUTE_HEADER))) {
    return <CommerceRecoveryBoundary enabled initialRecovery>{children}</CommerceRecoveryBoundary>;
  }
  const workspace = await getWorkspace();
  const proof = await requireSessionMutationProof();
  const [operationalAuthority,brand,lang]=await Promise.all([readOperationalAuthority(proof),currentBrand(),
    englishOnlyRelease() ? 'en' as const : readPortalLanguage(proof).then(result=>result.language).catch(readSignedInLanguageFallback)]);
  const preferenceCookie = "nevora_sidebar_" + createHash("sha256").update(workspace.id + ":" + session.id).digest("hex").slice(0,16);
  const initialCollapsed = (await cookies()).get(preferenceCookie)?.value === "collapsed";
  const payrollCapabilities = brand.modules.payStatements && payrollFeatureEnabled() ? await readPayrollCapabilities(proof) : undefined;
  return (
    <PortalLangProvider lang={lang}><CommerceRecoveryBoundary enabled={recoveryEnabled} shell={<AppShell
      key={session.id}
      workspaceName={workspace.name}
      initialCollapsed={initialCollapsed}
      preferenceCookie={preferenceCookie}
      notificationAuthority={employeeViewAuthority(proof,"notifications")}
      messagesAuthority={["EMPLOYEE","LEAD"].includes(session.role)?employeeViewAuthority(proof,"communications"):undefined}
      communicationAuthority={["EMPLOYEE","LEAD"].includes(session.role)?communicationAuthority(proof):undefined}
      notificationsEnabled={nativeApp?!!readNativeRegistrationConfig(process.env):readNotificationConfig(process.env).featureEnabled}
      nativeApp={nativeApp}
      payrollCapabilities={payrollCapabilities}
      brand={{ style: brand.style, logoUrl: brand.logoUrl }}
      presentation={{ billingEnabled:recoveryEnabled,ownerAdvisorEnabled: readFeatureFlags(process.env).ownerAdvisor, managerAdvisorEnabled: readFeatureFlags(process.env).managerAdvisor, modules: brand.modules, words: wordPreset(brand.words).en }}
      operationalAuthority={operationalAuthority}
      user={{
        id: session.id,
        firstName: session.firstName,
        lastName: session.lastName,
        role: session.role,
      }}
    >
      {/* Nov 9, 2026: the leave-staffing reads' actor and requests view binding (public freshness metadata, never a proof),
        and the one page-level notice for X-Nevora-Failure. */}
      <LeaveStaffingProvider authority={{ scope: ["OWNER", "MANAGER"].includes(session.role) ? "management" : "employee", actorId: session.id, view: employeeViewAuthority(proof, "requests") }}>
        <NevoraFailureNotice />
        {children}
      </LeaveStaffingProvider>
      {/* v5: shift changes opened from a shift rise as sheets over the page (intercepted routes in @sheet). */}
      {sheet}
      {/* Face ID offer after a password sign-in (hidden unless NEXT_PUBLIC_NEVORA_PASSKEYS=on). */}
      <PasskeyOffer />
      {/* Review B6 (NV-326): the B entrance plays on the first page of a session only. */}
      <BEntrance />
      {/* Dec 9, 2026 (web catch-up, gap 1): an Employee's or Lead's band follows the time of day, as on the iPhone. */}
      {["EMPLOYEE","LEAD"].includes(session.role) ? <BandLightClock /> : null}
    </AppShell>}>{children}</CommerceRecoveryBoundary></PortalLangProvider>
  );
}
