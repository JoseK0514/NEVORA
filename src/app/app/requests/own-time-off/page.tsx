import { notFound } from "next/navigation";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { readOwnManagedLeave } from "@/lib/workforce/leave.server";
import { currentPresentation } from "@/lib/workspace-presentation/current.server";
import { readPageLang } from "@/lib/i18n/page-lang.server";
import { CorpNav, CorpPage, CorpTitle } from "@/components/corp/corp";
import { OwnTimeOff, type OwnTimeOffRow } from "./own-time-off";
import { OWN_TIME_OFF_COPY } from "./own-time-off-copy";
import "./own-time-off.css";

export async function generateMetadata() { return { title: OWN_TIME_OFF_COPY[await readPageLang()].title }; }

/** The Owner's own time off (Codex contract, Dec 8, 2026; the iPhone's Requests → Your time off). Owners only: a Manager's
 * own time off still goes to someone else, through their Requests. A failed read says so; it never shows as "none". */
export default async function OwnTimeOffPage() {
  const proof = await requireSessionMutationProof();
  if (proof.employee.role !== "OWNER") notFound();
  const lang = await readPageLang(), t = OWN_TIME_OFF_COPY[lang];
  const { modules } = await currentPresentation();
  const read = await readOwnManagedLeave(proof).catch(() => null);
  const rows: OwnTimeOffRow[] | null = read ? read.map(r => ({
    id: r.id, startDate: r.startDate, endDate: r.endDate, status: r.status,
    ...(r.startTime && r.endTime ? { startTime: r.startTime, endTime: r.endTime } : {}),
    ...(r.ownChange ? { ownChange: true as const } : {}), ...(r.reason ? { reason: r.reason } : {}),
  })) : null;
  return <CorpPage className="c-page--narrow c-own-off" labelledBy="own-time-off-title" lang={lang}>
    <CorpNav back={{ href: "/app/requests/hub", label: t.requests }} title={t.title} phoneOnly />
    <CorpTitle id="own-time-off-title" title={t.title} sub={t.lead} wide />
    <OwnTimeOff rows={rows} enabled={modules.timeOff} lang={lang} />
  </CorpPage>;
}
