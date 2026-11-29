import * as react from "react" with { rstest: 'importActual' };
import type { ComponentProps, ReactElement } from "react";
import { afterEach, beforeEach, expect, it, rs } from "@rstest/core";
import { webcrypto } from "node:crypto";
import { isCopyOperationId, type CopyCommand } from "@/lib/scheduling/copy-command";
import { ScheduleCopyForm } from "./schedule-copy-form";

const hooks = rs.hoisted(() => ({
  cursor: 0, slots: [] as unknown[], mounted: false,
  effect: undefined as undefined | (() => void | (() => void)),
}));
const router = rs.hoisted(() => ({ push: rs.fn(), refresh: rs.fn() }));
rs.mock("next/navigation", () => ({ useRouter: () => router }));
rs.mock("@/lib/i18n/portal-lang", () => ({ usePortalLang: () => "en" }));
rs.mock("react", () => ({
  ...react,
  useState(initial: unknown) {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = initial;
    return [hooks.slots[index], (value: unknown) => { hooks.slots[index] = value; }];
  },
  useRef(initial: unknown) {
    const index = hooks.cursor++;
    return hooks.slots[index] ??= { current: initial };
  },
  useEffect(effect: typeof hooks.effect) { if (!hooks.mounted) hooks.effect = effect; },
  useTransition: () => [false, (run: () => void) => run()],
}));

const actorId = "fictional-owner";
const key = `nevora-copy-pending:${actorId}`;
const original: CopyCommand = { operationId: "11111111-1111-4111-8111-111111111111", kind: "PREVIOUS_WEEK", weekStart: "2026-11-23" };
const elsewhere = { ...original, operationId: "22222222-2222-4222-9222-222222222222" };
let storage: Map<string, string>, requests: Array<{operationId?: string; recover?: string}>;
let cleanup: void | (() => void);
function mount(props: ComponentProps<typeof ScheduleCopyForm>) {
  const render = () => {
    hooks.cursor = 0;
    const view = ScheduleCopyForm(props);
    const button = (node: unknown): ComponentProps<"button"> | null => {
      if (Array.isArray(node)) return node.map(button).find(Boolean) ?? null;
      if (!node || typeof node !== 'object' || !('props' in node)) return null;
      const element = node as ReactElement<{children?: unknown}>;
      return element.type === 'button' ? element.props as ComponentProps<'button'> : button(element.props.children);
    };
    return button(view);
  };
  render();
  hooks.mounted = true;
  cleanup = hooks.effect?.();
  return render;
}
async function click(button: ComponentProps<"button"> | null) {
  expect(button?.disabled).toBe(false);
  (button!.onClick as () => void)();
  await new Promise<void>(resolve => setImmediate(resolve));
}
beforeEach(() => {
  hooks.slots = []; hooks.mounted = false; hooks.effect = undefined;
  rs.clearAllMocks(); storage = new Map(); requests = [];
  rs.stubGlobal("window", new EventTarget());
  rs.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, value: string) => storage.set(k, value), removeItem: (k: string) => storage.delete(k) });
  rs.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const command = JSON.parse(String(init.body));
    requests.push(command);
    return Response.json({ state: "complete", operationId: command.operationId ?? command.recover });
  });
});
afterEach(() => { cleanup?.(); cleanup = undefined; rs.unstubAllGlobals(); });

it("opens a valid receipt even when the browser provides getRandomValues alone", async () => {
  rs.stubGlobal("crypto", { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
  const render = mount({ actorId, command: original });
  await click(render());
  expect(requests).toHaveLength(0);
  expect(storage.has(key)).toBe(false);
  await click(render());
  expect(requests).toHaveLength(1);
  expect(isCopyOperationId(requests[0].operationId)).toBe(true);
  expect(storage.has(key)).toBe(false);
  expect(router.push).toHaveBeenCalledWith(`/app/schedule/copy-receipt?operation=${requests[0].operationId}`);
});

it("retries the exact locally retained request from its receipt after a pre-capture disconnect", async () => {
  storage.set(key, JSON.stringify(original));
  await click(mount({ actorId, receiptOperationId: original.operationId })());
  expect(requests).toEqual([original]);
  expect(router.refresh).toHaveBeenCalledOnce();
  expect(storage.has(key)).toBe(false);
});

it("cannot replay another receipt or pick up another tab's command between rendering and clicking", async () => {
  storage.set(key, JSON.stringify(elsewhere));
  const render = mount({ actorId, receiptOperationId: original.operationId });
  expect(render()).toBeNull();
  storage.set(key, JSON.stringify(original));
  window.dispatchEvent(new Event("storage"));
  const available = render();
  storage.set(key, JSON.stringify(elsewhere));
  await click(available);
  expect(render()).toBeNull();
  expect(requests).toEqual([]);
  expect(storage.get(key)).toBe(JSON.stringify(elsewhere));
});

it("recovers a server-captured command by its ID and preserves an unrelated pending local copy", async () => {
  storage.set(key, JSON.stringify(elsewhere));
  await click(mount({ actorId, command: original, retryReceipt: true })());
  expect(requests).toEqual([{ recover: original.operationId }]);
  expect(storage.get(key)).toBe(JSON.stringify(elsewhere));
  expect(router.refresh).toHaveBeenCalledOnce();
});

it('keeps the roster view with the receipt while the saved copy command contains only the scheduling operation', async () => {
  const rosterReturn = '/app/schedule?week=' + original.weekStart + '&location=loc-1&by=person';
  const render = mount({ actorId, command: original, rosterReturn });
  await click(render());
  await click(render());
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toHaveProperty('rosterReturn');
  expect(router.push).toHaveBeenCalledWith('/app/schedule/copy-receipt?operation=' + requests[0].operationId + '&rosterReturn=' + encodeURIComponent(rosterReturn));
});
