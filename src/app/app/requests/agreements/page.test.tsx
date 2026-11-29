import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, rs } from "@rstest/core";
const f = rs.hoisted(() => ({ read: rs.fn(), lang: "en" }));
rs.mock("@/lib/auth/session", () => ({ requireSessionMutationProof: async () => ({ employee: { role: "OWNER" } }) }));
rs.mock("@/lib/data/pending-agreement-changes.server", () => ({ readPendingAgreementChanges: f.read }));
rs.mock("@/lib/i18n/page-lang.server", () => ({ readPageLang: async () => f.lang }));
rs.mock("@/components/company-access/scoped-read-frame", () => ({ ScopedReadFrame: ({ children }: {children: ReactNode}) => children }));
rs.mock("@/components/company-access/operational-unavailable", () => ({ OperationalUnavailable: ({ reason }: {reason: string}) => <p>{reason}</p> }));
import AgreementRequestsPage from "./page";

const ready = (data: unknown[]) => ({ state: "ready", data, authority: "fixture", observedAt: "", validForMs: 5000 });
beforeEach(() => { f.read.mockReset(); f.lang = "en"; });

it.each(["en","es"])("lists the person's pending changes and keeps the Team directory reachable in %s", async lang => {
  f.lang = lang;
  f.read.mockResolvedValue(ready([{ employeeId: "employee/1", firstName: "Rosa", lastName: "Díaz", primaryLocation: "Condado", pendingCount: 2 }]));
  const html = renderToStaticMarkup(await AgreementRequestsPage());
  expect(html).toContain("Rosa Díaz");
  expect(html).toContain(lang === "es" ? "Condado · 2 cambios pendientes" : "Condado · 2 pending changes");
  expect(html).toContain('href="/app/employees/employee%2F1/restrictions?from=agreement-requests"');
  expect(html).toContain('href="/app/employees"');
  expect(html.match(/href="\/app\/requests\/hub"/g)).toHaveLength(1);
});

it("only shows the empty message after a successful read", async () => {
  f.read.mockResolvedValue(ready([]));
  expect(renderToStaticMarkup(await AgreementRequestsPage())).toContain("No agreement changes are waiting");
  for (const reason of ["access_denied", "read_failed"]) {
    f.read.mockResolvedValue({ state: "unavailable", reason });
    const failed = renderToStaticMarkup(await AgreementRequestsPage());
    expect(failed).toContain(reason);
    expect(failed).not.toContain("No agreement changes are waiting");
  }
});
