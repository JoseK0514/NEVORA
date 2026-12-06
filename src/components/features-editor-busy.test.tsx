import * as actualReact from "react" with { rstest: 'importActual' };
import { afterEach, expect, it, rs } from "@rstest/core";
import type { ReactElement, ReactNode } from "react";

const host = rs.hoisted(() => ({ index: 0, slots: [] as unknown[], effects: [] as (() => unknown)[], lang: "en" as "en" | "es" }));
rs.mock("react", () => ({
  ...actualReact,
  useState: (initial: unknown) => {
    const index = host.index++;
    if (!(index in host.slots)) host.slots[index] = initial;
    return [host.slots[index], (next: unknown) => { host.slots[index] = typeof next === "function" ? next(host.slots[index]) : next; }];
  },
  useRef: (initial: unknown) => {
    const index = host.index++;
    return host.slots[index] ??= { current: initial };
  },
  useEffect: (fn: () => unknown) => { host.effects.push(fn); },
}));
rs.mock("next/navigation", () => ({ useRouter: () => ({ refresh: rs.fn() }) }));
rs.mock("@/lib/i18n/portal-lang", () => ({ usePortalLang: () => host.lang }));
import { FeaturesEditor } from "./features-editor";
import { RadioRowB, ResultB, SwitchRowB } from "@/app/app/settings/settings-b-form";

function visit(children: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(children)) return children.flatMap(visit);
  if (!actualReact.isValidElement<Record<string, unknown>>(children)) return [];
  return [children, ...visit(children.props.children as ReactNode)];
}
function draw(blockers = {}, disabled: ("payStatements" | "timeOff")[] = ["payStatements"]) {
  host.index = 0;
  host.effects = [];
  return visit(FeaturesEditor({ revision: 1, preset: "standard", disabled, blockers }));
}
const toggle = (nodes: ReturnType<typeof draw>) => nodes.find(n => n.type === SwitchRowB && n.props.id === "module-timeOff")!.props;

afterEach(() => { rs.unstubAllGlobals(); rs.useRealTimers(); host.slots = []; });

it.each(["en", "es"] as const)("keeps time off on and takes the owner to pending requests after a 409 in %s", async lang => {
  host.lang = lang;
  rs.useFakeTimers();
  rs.stubGlobal("window", { setTimeout, clearTimeout });
  const send = rs.fn(async () => Response.json({ state: "busy", module: "timeOff", count: 1 }, { status: 409 }));
  rs.stubGlobal("fetch", send);
  const initiallyBlocked = toggle(draw({timeOff: 1}));
  expect(initiallyBlocked.disabled).toBe(false);
  expect(initiallyBlocked.checked).toBe(true);
  expect(initiallyBlocked.description).toMatch(lang === "en" ? /1 open request/i : /1 solicitud abierta/i);
  const open = toggle(draw());
  expect(open.disabled).toBe(false);
  (open.onChange as () => void)();
  draw();
  host.effects.forEach(effect => effect());
  await rs.advanceTimersByTimeAsync(401);
  expect(send).toHaveBeenCalledTimes(1);
  const output = draw();
  expect(toggle(output).checked).toBe(true);
  const refusal = output.find(n => n.type === ResultB)!;
  expect(String(refusal.props.children)).toMatch(lang === "en" ? /1 request.*first/i : /1 solicitud.*primero/i);
  const action = refusal.props.action as ReactElement<{href?:string, children?:ReactNode}>;
  expect(action.props.href).toBe("/app/requests");
  expect(action.props.children).toBe(lang === "en" ? "Review time-off requests" : "Revisar solicitudes de días libres");
});

it.each(["en", "es"] as const)("saves vocabulary and pauses intake with waiting requests, without duplicate saves in %s", async lang => {
  host.lang = lang;
  rs.useFakeTimers();
  rs.stubGlobal("window", { setTimeout, clearTimeout, dispatchEvent: rs.fn() });
  const send = rs.fn(async (_url: string, init: RequestInit) => {
    const command = JSON.parse(String(init.body));
    return Response.json({ state: "saved", result: { operationId: command.operationId, revision: command.expectedRevision + 1 } });
  });
  rs.stubGlobal("fetch", send);
  const blockers = { timeOff: 3, marketplace: 2 };
  const nodes = draw(blockers);
  const word = nodes.find(n => n.type === RadioRowB && n.props.value === "retail")!;
  (word.props.onChange as () => void)();
  (toggle(nodes).onChange as () => void)();
  draw(blockers);
  host.effects.forEach(effect => effect());
  await rs.advanceTimersByTimeAsync(450);
  const result = draw(blockers);
  expect(toggle(result).checked).toBe(false);
  expect(result.find(n => n.type === RadioRowB && n.props.value === "retail")?.props.checked).toBe(true);
  expect(result.find(n => n.type === SwitchRowB && n.props.id === "module-payStatements")?.props.disabled).toBe(false);
  expect(result.find(n => n.props.href === "/app/requests?tab=pending")).toBeDefined();
  expect(result.find(n => n.props.href === "/app/exchange?tab=pending")).toBeDefined();
  expect(send.mock.calls.map(call => JSON.parse(String(call[1].body)))).toMatchObject([
    { section: "words", expectedRevision: 1, preset: "retail" },
    { section: "modules", expectedRevision: 2, disabled: ["timeOff", "payStatements"] },
  ]);
  expect(JSON.parse(String(send.mock.calls[1][1].body))).not.toHaveProperty("payToolsEnabled");
  host.effects.forEach(effect => effect());
  await rs.advanceTimersByTimeAsync(850);
  expect(send).toHaveBeenCalledTimes(2);
});

it.each(["en", "es"] as const)("sends explicit owner consent only when changing the pay switch in %s", async lang => {
  host.lang = lang;
  rs.useFakeTimers();
  rs.stubGlobal("window", { setTimeout, clearTimeout });
  const send = rs.fn(() => new Promise<Response>(() => {}));
  rs.stubGlobal("fetch", send);
  const row = draw({}, ["payStatements"]).find(n => n.type === SwitchRowB && n.props.id === "module-payStatements")!;
  expect(row.props).toMatchObject({ disabled: false, checked: false });
  expect(row.props.label).toBe(lang === "en" ? "Pay tools" : "Herramientas de pago");
  expect(row.props.description).toMatch(lang === "en" ? /estimates/ : /estimado/);
  (row.props.onChange as () => void)();
  draw({}, ["payStatements"]);
  host.effects.forEach(effect => effect());
  await Promise.resolve();
  expect(send).toHaveBeenCalledWith("/api/workspace-presentation", expect.objectContaining({
    body: expect.stringContaining('"payToolsEnabled":true')
  }));
});

it('starts saving before navigating away can cancel a newly selected setting', async () => {
  host.lang = 'en';
  rs.useFakeTimers();
  rs.stubGlobal('window', { setTimeout, clearTimeout });
  const send = rs.fn(() => new Promise<Response>(() => {}));
  rs.stubGlobal('fetch', send);
  (toggle(draw()).onChange as () => void)();
  draw();
  const cleanups = host.effects.map(effect => effect());
  for (const dispose of cleanups) if (typeof dispose === 'function') dispose();
  await Promise.resolve();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith('/api/workspace-presentation', expect.objectContaining({ keepalive: true }));
});
