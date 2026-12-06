import * as actualReact from "react" with { rstest: "importActual" };
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, expect, it, rs } from "@rstest/core";
import { applyRestrictionCommand, emptyRestrictionDocument, RestrictionError } from "@/lib/scheduling/restrictions";
import type { RestrictionsClient } from "@/lib/scheduling/restrictions-client";
import { addDays } from "@/lib/date-utils";
import { RestrictionsScreen } from "./restrictions-screen";
import { WeekEditor } from "./week";

// Drive the screen's real mount/reconnect listener and buttons without a browser.
const hooks = rs.hoisted(() => ({
  cursor: 0, slots: [] as { value: unknown }[], mount: [] as (() => void)[], mounted: false,
}));
rs.mock("react", () => ({
  ...actualReact,
  useState(initial: unknown) {
    const index = hooks.cursor++;
    const slot = hooks.slots[index] ??= { value: typeof initial === "function" ? initial() : initial };
    return [slot.value, (next: unknown) => { slot.value = typeof next === "function" ? next(slot.value) : next; }];
  },
  useRef(initial: unknown) { return (hooks.slots[hooks.cursor++] ??= { value: { current: initial } }).value; },
  useMemo: (compute: () => unknown) => compute(),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => { if (!hooks.mounted) hooks.mount.push(effect); },
}));
rs.mock("@/components/owner-b/use-owner-lang", () => ({ useViewLang: () => "en" }));
rs.mock("@/components/kit/use-discard-guard", () => ({ useDiscardGuard: () => ({ asking: false }) }));

function elements(value: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(value)) return [];
  return [value, ...elements(value.props.children as ReactNode)];
}
const settle = () => new Promise<void>(resolve => setImmediate(resolve));
const weekdayOff = (dayOfWeek: number) => ({ dayOfWeek, startTime: "00:00", endTime: "24:00" });
const owner = { actorId: "Fictional Owner", actorRole: "OWNER" as const, now: "2030-10-14T14:00:00Z", earliestWeek: "2030-10-14" };

afterEach(() => {
  hooks.cursor = 0; hooks.slots.length = 0; hooks.mount.length = 0; hooks.mounted = false;
  rs.unstubAllGlobals();
});

it.each(["Change the agreement", "Set the agreed times", "No restrictions"])(
  "%s retains its reviewed revision when reconnect reads a concurrent management change", async entry => {
    const events = new EventTarget();
    rs.stubGlobal("window", events);
    let document = emptyRestrictionDocument();
    function otherOwnerSaves(effectiveWeek: string, day: number) {
      document = applyRestrictionCommand(document, {
        kind: "SET", operationId: crypto.randomUUID(), expectedRevision: document.revision,
        effectiveWeek, unavailable: [weekdayOff(day)], reason: "Agreed day off",
      }, { ...owner, actorId: "Second fictional Owner" }).document;
    }
    if (entry === "Change the agreement") otherOwnerSaves("2030-10-14", 3);
    const editedRevision = document.revision;
    const command = rs.fn<RestrictionsClient["command"]>(async (_id, input) => {
      try {
        const result = applyRestrictionCommand(document, input, owner);
        document = result.document;
        return { kind: "saved", ...result, snapshot: { document, legacyUnconfirmed: false } };
      } catch (error) {
        if (error instanceof RestrictionError && error.code === "conflict") return { kind: "conflict" };
        throw error;
      }
    });
    const client: RestrictionsClient = {
      command,
      read: async () => ({
        kind: "ready",
        snapshot: { document, legacyUnconfirmed: !document.versions.length,
          earliestWeek: addDays(document.versions.at(-1)?.effectiveWeek ?? "2030-10-14", 7) },
      }),
    };
    function render() {
      hooks.cursor = 0;
      return elements(RestrictionsScreen({ scope: "management", actorId: owner.actorId, employeeId: "Fictional Employee",
        name: "Maria Rivera", firstName: "Maria", backHref: "/app/employees/example", view: "fixture",
        now: new Date(owner.now), timeZone: "America/Puerto_Rico", client }));
    }
    function click(label: string) {
      const button = render().find(node => node.props.children === label && typeof node.props.onClick === "function");
      if (!button) throw Error("Missing button: " + label);
      (button.props.onClick as () => void)();
    }
    render();
    hooks.mounted = true;
    for (const effect of hooks.mount) effect();
    await settle();
    click(entry);
    if (entry !== "No restrictions") {
      const editor = render().find(node => node.type === WeekEditor) as ReactElement<Parameters<typeof WeekEditor>[0]>;
      editor.props.onChange({ ...editor.props.plan, 5: { mode: "none" } });
      click("Review");
    }

    otherOwnerSaves("2030-10-21", 1);
    events.dispatchEvent(new Event("online"));
    await settle();
    click("Save agreement");
    await settle();
    expect(command.mock.calls[0][1].expectedRevision).toBe(editedRevision);
    expect(document.revision).toBe(editedRevision + 1);
    expect(document.versions.at(-1)?.unavailable).toEqual([weekdayOff(1)]);

    click("Review again");
    click("Review");
    click("Save agreement");
    await settle();
    expect(command.mock.calls[1][1]).toMatchObject({ expectedRevision: editedRevision + 1, effectiveWeek: "2030-10-28" });
    expect(document.revision).toBe(editedRevision + 2);
  },
);
