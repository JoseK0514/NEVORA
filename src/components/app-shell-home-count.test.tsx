import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, rs } from "@rstest/core";

// Dec 2 UX review (Wave 1 F, Jose approved Dec 2, 2026): the Owner's phone bar carries one Things to do count, on Home.
rs.mock("next/navigation", () => ({ usePathname: () => "/app/timecards", useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams() }));
rs.mock("next/link", () => ({
  default: ({ href, children, ...props }: ComponentProps<"a">) => createElement("a", { href, ...props }, children),
  useLinkStatus: () => ({ pending: false }),
}));
rs.mock("@/app/login/actions", () => ({ logout: rs.fn() }));
rs.mock("next/image", () => ({ default: () => null }));
// The shared Things to do count (the sidebar badge's number), as the shell's reader would return it.
rs.mock("./use-inbox-count", () => ({ useInboxCount: () => 6 }));
const { AppShell } = await import("./app-shell");

const company = { state: "ready" as const, employeeId: "actor", role: "MANAGER" as const, source: "LEGACY_ADOPTION" as const, scope: { mode: "COMPANY" as const, locationIds: [] as [] }, scopeRevision: 1, authority: "fictional", locations: [], observedAt: "2026-10-14T12:00:00Z", validForMs: 15000 };
const bar = (role: "OWNER" | "MANAGER") => {
  const html = renderToStaticMarkup(<AppShell workspaceName="Fictional Café" operationalAuthority={company} user={{ id: "actor", firstName: "Sam", lastName: "Cruz", role }}><h1>Time</h1></AppShell>);
  return html.split('aria-label="Mobile navigation"')[1].split("</nav>")[0];
};

it("puts the Owner's one Things to do count on the Home tab and on no other tab", () => {
  const mobile = bar("OWNER");
  expect(mobile.match(/class="b-tab-badge"/g)).toHaveLength(1);
  // The tab's name starts with its own label, then the count as drawn (label in name).
  expect(mobile).toMatch(/<a href="\/app"[^>]*aria-label="Home, 6"[^>]*>[\s\S]*?<span>Home<\/span> <span class="b-tab-badge" aria-hidden="true">6<\/span>/);
  // Requests carries no second count: its time-off requests are part of the 6.
  expect(mobile).not.toMatch(/aria-label="Requests, /);
});

it("keeps a Manager's count on the To do tab, as before", () => {
  const mobile = bar("MANAGER");
  expect(mobile.match(/class="b-tab-badge"/g)).toHaveLength(1);
  expect(mobile).toMatch(/<a href="\/app\/inbox"[^>]*aria-label="To do, 6"/);
  expect(mobile).not.toMatch(/aria-label="Home, 6"/);
});
