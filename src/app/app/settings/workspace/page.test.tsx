import { beforeEach, expect, it, rs } from '@rstest/core';
import { renderToStaticMarkup } from "react-dom/server";

const mocks = rs.hoisted(() => ({
  requireRoles: rs.fn(async () => ({ id: "owner", role: "OWNER" })),
  workspace: rs.fn(), settings: rs.fn(), proof: { employee: { id: "owner", role: "OWNER" } },
}));
rs.mock("next/navigation", () => ({ useRouter: () => ({ refresh: rs.fn() }) }));
rs.mock("@/lib/auth/permissions", () => ({ requireRoles: mocks.requireRoles }));
rs.mock("@/lib/auth/session", () => ({ requireSessionMutationProof: async () => mocks.proof }));
rs.mock("@/lib/data/workspaces", () => ({ getWorkspace: mocks.workspace }));
rs.mock("@/lib/workforce/settings.server", () => ({ readWorkforceSettings: mocks.settings }));
rs.mock("../actions", () => ({ saveWorkspaceProfileAction: rs.fn() }));
import WorkspacePage from "./page";

beforeEach(() => {
  rs.clearAllMocks();
  mocks.workspace.mockResolvedValue({ name: "Northside Operations", timeZone: "America/Puerto_Rico", updatedAt: "reviewed.123456" });
  mocks.settings.mockResolvedValue({ calendar: { startsOn: 0, revision: 2 } });
});

it("opens the editable company zone and saved planning week to Owners", async () => {
  const html = renderToStaticMarkup(await WorkspacePage());
  expect(mocks.requireRoles).toHaveBeenCalledWith(["OWNER"]);
  expect(mocks.settings).toHaveBeenCalledWith(mocks.proof);
  expect(html).toMatch(/<input(?=[^>]*name="name")(?=[^>]*maxLength="160")(?=[^>]*required="")(?=[^>]*enterKeyHint="next")(?=[^>]*value="Northside Operations")[^>]*\/>/);
  expect(html).toContain('name="expectedUpdatedAt" value="reviewed.123456"');
  expect(html).toMatch(/<select[^>]*name="timeZone"/);
  expect(html).toContain('<option value="America/Puerto_Rico" selected="">Puerto Rico · AST</option>');
  expect(html).toContain('Shifts keep their scheduled local hours in the new time zone');
  expect(html).toMatch(/<select id="planning-week-start"[^>]*>/);
  expect(html).toContain('<option value="0" selected="">Sunday</option>');
  expect(html).toContain('type="submit" form="company-profile-form"');
  expect(html).toContain('data-save-on-change=""');
  expect(html.indexOf('</form>')).toBeLessThan(html.indexOf('id="planning-week-start"'));
});

it("keeps an existing named zone selectable and reports calendar read failure", async () => {
  mocks.workspace.mockResolvedValue({ name: "Northside Operations", timeZone: "America/Argentina/Buenos_Aires", updatedAt: "v2" });
  mocks.settings.mockRejectedValue(new Error("unavailable"));
  const html = renderToStaticMarkup(await WorkspacePage());
  expect(html).toContain('<option value="America/Argentina/Buenos_Aires" selected="">');
  expect(html).toContain("Week start could not load");
  expect(html).not.toContain('id="planning-week-start"');
});

it("checks access before loading either setting", async () => {
  mocks.requireRoles.mockRejectedValueOnce(new Error("Forbidden"));
  await expect(WorkspacePage()).rejects.toThrow("Forbidden");
  expect(mocks.workspace).not.toHaveBeenCalled();
  expect(mocks.settings).not.toHaveBeenCalled();
});
