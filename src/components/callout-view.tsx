"use client";

import "./shift-change-desktop.css";
import Link from "next/link";
import { creationViewCopy } from "./employee-mobile/copy/creation-view";
import { momentsCopy } from "./owner-b/moments-copy";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { swapCopy } from "./swap-copy";
import { ReviewedCalloutForm } from "./reviewed-callout-form";
import { CalloutSentBoundary } from "./wave-a/callout-sent";
import { QuietPage } from "./quiet/quiet";
import type { ExchangeShift } from "../lib/data/exchanges";

/* "Unable to work" in the v5 "One look" (approved Oct 24, 2026; mockup E05). Opened from a shift it is a sheet over
 * Schedule; by its URL, the same content as a page. The shift, the six reasons, an optional note, Send in the bar.
 * Same reviewed fields, validation and result as before. */
export function CalloutView({
  shift,
  fields,
  error,
  reportId,
}: {
  shift: ExchangeShift;
  fields: Readonly<Record<string, string>> | null;
  error?: string;
  reportId?: string;
}) {
  const lang = usePortalLang();
  const t = swapCopy(lang).callout;
  if (reportId) return <QuietPage className="q-shiftchange"><h1>{creationViewCopy[lang].alreadyReported}</h1>
    <Link className="q-btn q-btn--sec" href={'/app/exchange?tab=requests&requestId='+encodeURIComponent(reportId)}>{momentsCopy(lang).viewRequest}</Link></QuietPage>;
  return (
    <CalloutSentBoundary shift={shift}>
      <QuietPage className="q-shiftchange">
        <ReviewedCalloutForm fields={fields} shift={shift} error={error ? (error === "details" ? t.details : t.reason) : undefined} />
      </QuietPage>
    </CalloutSentBoundary>
  );
}
