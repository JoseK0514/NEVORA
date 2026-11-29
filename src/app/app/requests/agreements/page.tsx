import { OperationalUnavailable } from "@/components/company-access/operational-unavailable";
import { ScopedReadFrame } from "@/components/company-access/scoped-read-frame";
import { CorpBody, CorpCard, CorpLink, CorpNav, CorpPage, CorpRow, CorpRows, CorpTitle } from "@/components/corp/corp";
import { requireSessionMutationProof } from "@/lib/auth/session";
import { scopedObservation } from "@/lib/company-access/observation";
import { readPendingAgreementChanges } from "@/lib/data/pending-agreement-changes.server";
import { readPageLang } from "@/lib/i18n/page-lang.server";
import { ownerHubCopy } from "../hub/owner-hub-copy";

const queueCopy = {
  en: {
    waiting: "Waiting for review", empty: "No agreement changes are waiting for review.",
    team: "Find someone else in Team", ownerOnly: "Only the Owner can open this list.",
    access: "Home shows the pages available to you.",
    count: (n: number) => n === 1 ? "1 pending change" : `${n} pending changes`,
  },
  es: {
    waiting: "Por revisar", empty: "No hay cambios de disponibilidad acordada por revisar.",
    team: "Buscar a otra persona en Equipo", ownerOnly: "Solo el dueño puede abrir esta lista.",
    access: "En Inicio puedes ver las páginas a las que tienes acceso.",
    count: (n: number) => n === 1 ? "1 cambio pendiente" : `${n} cambios pendientes`,
  },
};

export async function generateMetadata() { return { title: ownerHubCopy[await readPageLang()].agreements }; }

export default async function AgreementRequestsPage() {
  const proof = await requireSessionMutationProof();
  const lang = await readPageLang();
  const { agreements: title, title: requests } = ownerHubCopy[lang];
  const t = queueCopy[lang];
  const back = { href: "/app/requests/hub", label: requests };
  const result = await readPendingAgreementChanges(proof);
  if (result.state === "unavailable") {
    return <OperationalUnavailable title={title} reason={result.reason} lang={lang} back={back}
      closed={proof.employee.role === "OWNER" ? undefined : { title: t.ownerOnly, line: t.access }} />;
  }
  return <ScopedReadFrame observation={scopedObservation(result)} lang={lang}>
    <CorpPage className="c-page--narrow" lang={lang} label={title}>
      <CorpNav back={back} title={title} titleId="agreements-nav" phoneOnly />
      <CorpTitle id="agreements-title" title={title} wide actions={<CorpLink href={back.href}>{back.label}</CorpLink>} />
      <CorpCard label={t.waiting} footer={<CorpLink href="/app/employees">{t.team}</CorpLink>}>
        {result.data.length ? <CorpRows label={t.waiting}>{result.data.map(person => <li key={person.employeeId}>
          <CorpRow title={`${person.firstName} ${person.lastName}`.trim()} detail={`${person.primaryLocation} · ${t.count(person.pendingCount)}`}
            href={`/app/employees/${encodeURIComponent(person.employeeId)}/restrictions?from=agreement-requests`} prefetch={false} chevron />
        </li>)}</CorpRows> : <CorpBody>{t.empty}</CorpBody>}
      </CorpCard>
    </CorpPage>
  </ScopedReadFrame>;
}
