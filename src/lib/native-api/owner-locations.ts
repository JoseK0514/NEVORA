import type { LocationReadiness, LocationSetupIssueCode } from '@/lib/scheduling/location-readiness';

/**
 * Locations for the Owner's iPhone (Dec 10, 2026): the web's Settings > Locations list, add and edit, over the same
 * createLocation and updateLocation. A location has a name, a short name and an optional address; the web has no
 * per-location time zone. Closing one is an edit with `active: false`, refused with the server's blocker list.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const record = (v: unknown): Record<string, unknown> | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const exact = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const chars = (s: string) => [...s].length;

/** The same limits createLocation and updateLocation apply, checked here so a bad body is `invalid`, not `unknown`. */
function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t && chars(t) <= max ? t : null;
}
function address(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string') return undefined;
  const a = v.replace(/\r\n?/g, '\n').trim();
  if (chars(a) > 300 || /[\p{Cc}]/u.test(a.replaceAll('\n', ''))) return undefined;
  return a || null;
}

export type LocationCreate = { operationId: string; name: string; shortName: string; address: string | null };
export type LocationEdit = LocationCreate & { expectedVersion: string; active: boolean };

/** POST /owner/locations: {operationId, name, shortName, address}. */
export function parseLocationCreate(input: unknown): LocationCreate | null {
  const v = record(input);
  if (!v || !exact(v, ['operationId', 'name', 'shortName', 'address'])) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  const name = text(v.name, 160), shortName = text(v.shortName, 48), place = address(v.address);
  if (!name || !shortName || place === undefined) return null;
  return { operationId: v.operationId.toLowerCase(), name, shortName, address: place };
}

/** POST /owner/locations/{id}: {operationId, expectedVersion, name, shortName, address, active}. The version is the
 * location's `version` from the list; `active: false` closes it and `true` reopens it. */
export function parseLocationEdit(input: unknown): LocationEdit | null {
  const v = record(input);
  if (!v || !exact(v, ['operationId', 'expectedVersion', 'name', 'shortName', 'address', 'active'])) return null;
  if (typeof v.operationId !== 'string' || !UUID.test(v.operationId)) return null;
  if (typeof v.expectedVersion !== 'string' || !v.expectedVersion || v.expectedVersion.length > 64) return null;
  if (typeof v.active !== 'boolean') return null;
  const name = text(v.name, 160), shortName = text(v.shortName, 48), place = address(v.address);
  if (!name || !shortName || place === undefined) return null;
  return { operationId: v.operationId.toLowerCase(), expectedVersion: v.expectedVersion, name, shortName, address: place, active: v.active };
}

type Stored = { id: string; name: string; shortName: string; address?: string | null; active: boolean; updatedAt: string };

/** After a refused version: the location already reads as this edit asked (an earlier try landed and its reply was
 * lost), so the phone hears done rather than a conflict. */
export function alreadyEdited(location: Stored | undefined, edit: LocationEdit): boolean {
  return !!location && location.name === edit.name && location.shortName === edit.shortName &&
    (location.address ?? null) === edit.address && location.active === edit.active;
}

/** What's left to set up before Fill the week can staff a location, in the order the phone lists it. */
const SETUP: readonly LocationSetupIssueCode[] = ['COVERAGE_NOT_CONFIGURED', 'STAFFING_NOT_CONFIGURED', 'NO_ELIGIBLE_EMPLOYEES', 'POSITION_REQUIREMENT_INVALID'];

export type PhoneLocation = {
  id: string; name: string; shortName: string; address: string | null; active: boolean; version: string;
  state: 'ready' | 'setup' | 'closed'; setup: LocationSetupIssueCode[]; people: number;
};

/** Open locations first, each group by name; closed ones stay listed so they can be reopened, as on the web. */
export function projectLocations(locations: readonly Stored[], readiness: ReadonlyMap<string, LocationReadiness>, people: ReadonlyMap<string, number>): PhoneLocation[] {
  return locations.map(l => {
    const r = readiness.get(l.id);
    const codes = new Set(r?.issues.map(i => i.code) ?? []);
    const state: PhoneLocation['state'] = !l.active || r?.state === 'INACTIVE' ? 'closed' : r?.state === 'READY' ? 'ready' : 'setup';
    return {
      id: l.id, name: l.name, shortName: l.shortName, address: l.address ?? null, active: l.active, version: l.updatedAt,
      state, setup: state === 'setup' ? SETUP.filter(c => codes.has(c)) : [], people: people.get(l.id) ?? 0,
    };
  }).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

