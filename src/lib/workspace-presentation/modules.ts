import {firstReleaseEnabled, firstReleasePathAvailable} from "../first-release";

/** Company modules (B2). An Owner can turn off features the company doesn't
 * use. A module that is off disappears from navigation, tabs, the finder,
 * Home shortcuts and new requests. Previously opened requests can still be resolved. Turning
 * a module off never deletes anything: switching it back on restores it. */
export const MODULE_IDS = ["timeOff", "marketplace", "updates", "payStatements", "breaks"] as const;
export type ModuleId = (typeof MODULE_IDS)[number];
export type EnabledModules = Record<ModuleId, boolean>;

export type ModuleDefinition = {
  id: ModuleId;
  name: string;
  description: string;
  /** What changes for the team while it is off. */
  offNote: string;
};

export const MODULES: ModuleDefinition[] = [
  { id: "timeOff", name: "Time off", description: "Employees request time off and managers approve it.",
    offNote: "Employees can’t request time off. Approved time off stays on the schedule." },
  { id: "marketplace", name: "Shift swaps and cover", description: "Employees offer, swap and pick up open shifts.",
    offNote: "Employees can’t offer, swap or pick up shifts. Shifts already traded stay as they are." },
  { id: "updates", name: "Company updates", description: "Announcements people can be asked to confirm.",
    offNote: "Updates are hidden from everyone and nothing new can be posted. Past updates are kept." },
  { id: "payStatements", name: "Pay tools", description: "Show pay rates, scheduled pay estimates and available pay statements.",
    offNote: "Pay rates, estimates and statements stay hidden. Saved records are kept." },
  { id: "breaks", name: "Breaks on the Clocker", description: "Employees start and end breaks on Clocker tablets.",
    offNote: "Employees can’t start a break on the Clocker. A break already started can still be ended." },
];

export const ALL_MODULES_ON: EnabledModules = { timeOff: true, marketplace: true, updates: true, payStatements: true, breaks: true };

export const DEFAULT_MODULES: EnabledModules = releaseModules({ ...ALL_MODULES_ON, payStatements: false });

export function releaseModules(modules: EnabledModules): EnabledModules {
  return firstReleaseEnabled() ? { ...modules, marketplace: false, updates: false, payStatements: false } : modules;
}

export function enabledModules(disabled: readonly unknown[] | null | undefined, payToolsEnabled = false): EnabledModules {
  const off = new Set((disabled ?? []).filter((id): id is ModuleId => MODULE_IDS.includes(id as ModuleId)));
  return releaseModules(Object.fromEntries(MODULE_IDS.map(id => [id, !off.has(id) && (id !== "payStatements" || payToolsEnabled)])) as EnabledModules);
}

export const disabledList = (modules: EnabledModules): ModuleId[] => MODULE_IDS.filter(id => !modules[id]);

/** The module that owns a portal path, if any. The Requests overview stays:
 * it links existing histories, time corrections and requests to change agreed hours. */
export function moduleForPath(path: string): ModuleId | null {
  const pathname = path.split(/[?#]/, 1)[0];
  const under = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  if (under("/app/requests/hub")) return null;
  if (under("/app/requests")) return "timeOff";
  if (under("/app/exchange")) return "marketplace";
  if (under("/app/updates")) return "updates";
  if (under("/app/my-pay") || under("/app/payroll") || under("/app/settings/payroll") || under("/app/payroll-export/paid-time")) return "payStatements";
  if (under("/app/settings/breaks")) return "breaks";
  return null;
}

export const pathEnabled = (path: string, modules: EnabledModules = DEFAULT_MODULES) => {
  if (!firstReleasePathAvailable(path)) return false;
  const id = moduleForPath(path);
  return !id || modules[id];
};

/** Counts of requests that can be reviewed even when intake is closed. */
export type ModuleBlockers = Partial<Record<ModuleId, number>>;
export function blockerText(id: ModuleId, count: number): string {
  const n = count === 1 ? "1 request" : `${count} requests`;
  return id === "timeOff" ? `${n} for time off ${count === 1 ? "is" : "are"} waiting for a decision. Decide ${count === 1 ? "it" : "them"} first.`
    // Round 5 (Nov 7, 2026): the count includes swaps waiting on a teammate and can't-work requests, so the words say so.
    : `${count === 1 ? "1 shift request (swap, cover or can’t work) is" : `${count} shift requests (swaps, cover and can’t work) are`} still open. Let ${count === 1 ? "it" : "them"} finish first.`;
}
