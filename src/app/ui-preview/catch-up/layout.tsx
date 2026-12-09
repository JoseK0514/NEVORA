/* Web catch-up evidence (Dec 9, 2026): the signed-in app's own style sheets, in the app layout's order, so the preview
 * draws the new cards exactly as /app does. Development only (page.tsx). */
import "@/app/app/portal-design-system.css";
import "@/app/app/portal-refinement.css";
import "@/app/app/portal-gusto.css";
import "@/app/app/portal-desktop.css";
import "@/app/app/portal-motion.css";
import "@/components/kit/kit.css";
import "@/app/app/portal-premium.css";
import "@/app/app/premium-profile.css";
import "@/app/app/premium-wave-a.css";
import "@/app/app/premium-wave-b.css";
import "@/app/app/premium-wave-c.css";
import "@/app/app/premium-desktop.css";
import "@/app/app/premium-clean-manager.css";
import "@/app/app/clean-manager/schedule.css";
import "@/app/app/clean-manager/timecards.css";
import "@/app/app/clean-manager/insights.css";
import "@/app/app/clean-manager/updates.css";
import "@/app/app/clean-manager/notifications.css";
import "@/app/app/quiet-shell.css";
import "@/app/app/corp-shell.css";
import "@/app/app/corp-quiet-bridge.css";
import "@/app/app/corp-employee-bridge.css";
import "@/components/employee-mobile/mobile.css";
import "@/components/employee-mobile/requests.css";
import "@/components/employee-mobile/exchange.css";
import "@/components/employee-mobile/creation.css";
import "@/components/employee-mobile/planning.css";
import "@/components/employee-mobile/hours.css";
import "@/components/employee-mobile/messages.css";
import "@/app/app/owner-b-shell.css";
import "@/app/app/owner-b-pages.css";
import "@/components/employee-b/employee-b.css";
import "@/app/app/owner-b-desktop.css";
import "@/app/app/employee-b-desktop.css";
import "@/app/app/b-foundation.css";
import "@/app/app/owner-b-home.css";
import "@/app/app/owner-b-schedule.css";
import "@/app/app/owner-b-time-pay.css";
import "@/app/app/owner-b-requests.css";
import "@/app/app/owner-b-settings.css";
import "@/app/app/b-restrictions.css";
import "@/app/app/b-wages.css";
import "@/app/app/b-workforce.css";
import "@/app/app/b-payroll-import.css";
import "@/app/app/b-reminders.css";
import "@/app/app/b-review-details.css";
import "@/app/app/b-thirty-day.css";
import "@/app/app/b-sheet-heads.css";
import "@/app/app/employee-b-work.css";
import "@/app/app/employee-b-account.css";
import "@/app/app/b-motion.css";
import "@/app/app/b-moments.css";
import "@/app/app/b-shimmer.css";
// The band light sheet loads with BandLightClock in the app layout; the preview has no clock, so it loads the sheet here
// and the band is set by hand (<html data-nv-light="morning|night">).
import "@/components/band-light.css";
import type { ReactNode } from "react";

export default function CatchUpPreviewLayout({ children }: { children: ReactNode }) {
  return children;
}
