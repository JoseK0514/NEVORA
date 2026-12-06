import { beforeEach, expect, it, rs } from '@rstest/core';

const f = rs.hoisted(() => ({ alreadyPublished: new Set<string>(), warnings: {} as Record<string, boolean>, published: [] as string[], deniedAfter: false, events: [] as string[] }));
rs.mock("next/cache", () => ({ revalidatePath: rs.fn() }));
rs.mock("next/navigation", () => ({ redirect: (url: string) => { throw Object.assign(new Error("redirect"), { url }); } }));
rs.mock("@/lib/auth/session", () => ({ requireSessionMutationProof: async () => ({ employee: { id: "QAOWNER", role: "OWNER" } }) }));
rs.mock("@/lib/auth/permissions", () => ({ MANAGER_ROLES: ["OWNER", "MANAGER"], requireRoles: async () => ({ id: "QAOWNER", role: "OWNER" }) }));
rs.mock("@/lib/data/schedule-publication-review", () => ({ getSchedulePublishReadiness: async (_week: string, locationId: string) => ({ hasWarnings: !!f.warnings[locationId] }) }));
rs.mock("@/lib/data/schedules", () => ({ listScheduleStatuses: async () => [{locationId:"loc-1",status:"PUBLISHED"}] }));
rs.mock("@/lib/data/publication-revisions" , () => ({ publishScheduleChanges: async ({draftLocationIds}:{draftLocationIds:string[]}) => { f.events.push("combined:"+draftLocationIds.join(","));return {published:true}; }, publishScheduleWithRevision: async ({ locationId, draftOnly }: { locationId: string; draftOnly?: boolean }) => { if (draftOnly && f.alreadyPublished.has(locationId)) return { published: false }; f.events.push(`publish:${locationId}`); f.published.push(locationId); return { published: true }; } }));
rs.mock("@/lib/company-access/operational-scope.server", () => ({
  isOperationalAuthorizationError: (error: unknown) => !!(error as { denied?: boolean })?.denied,
}));
rs.mock("@/lib/workforce/authority.server", () => ({
  assertWorkforcePermission: async (_proof:unknown, _permission:unknown, _ids:unknown, _executor:unknown, original:unknown) => {
    f.events.push(original ? "recheck" : "admit");
    if (original && f.deniedAfter) throw Object.assign(new Error("denied"), { denied: true });
    return {scope:{mode:"COMPANY"}};
  },
}));
rs.mock("@/lib/data/management-session", () => ({ isManagementAuthorizationError: () => false }));
const { publishDraftsAction } = await import("./actions");

const form = (locations: string[], confirm = false) => { const data = new FormData(); data.set("weekStart", "2026-10-26"); for (const id of locations) data.append("locationId", id); if (confirm) data.set("confirmWarnings", "yes"); return data; };
const run = async (data: FormData) => { try { await publishDraftsAction(data); } catch (error) { return (error as { url?: string }).url; } };
beforeEach(() => { f.alreadyPublished.clear(); f.warnings = {}; f.published = []; f.deniedAfter = false; f.events = []; });

it("publishes every chosen draft through the revision writer, re-checking access after each, and opens Schedule", async () => {
  expect(await run(form(["loc-1", "loc-2"]))).toBe("/app/schedule?week=2026-10-26&published=all");
  expect(f.published).toEqual(["loc-1", "loc-2"]);
  expect(f.events).toEqual(["admit", "recheck", "publish:loc-1", "recheck", "publish:loc-2", "recheck"]);
  expect(await run(form(["loc-3"]))).toBe("/app/schedule?week=2026-10-26&published=loc-3");
});

it("stops for review when any draft has readiness warnings, and publishes only after Publish anyway", async () => {
  f.warnings["loc-2"] = true;
  expect(await run(form(["loc-1", "loc-2"]))).toBe("/app/schedule/publish?week=2026-10-26&review=1#publish-review");
  expect(f.published).toEqual([]);
  expect(await run(form(["loc-1", "loc-2"], true))).toBe("/app/schedule?week=2026-10-26&published=all");
  expect(f.published).toEqual(["loc-1", "loc-2"]);
});

it("refuses an invalid week or no locations, and stops when access changes mid-way", async () => {
  const bad = form([]); expect(await run(bad)).toBe("/app/schedule?error=INVALID_PUBLISH");
  f.deniedAfter = true;
  expect(await run(form(["loc-1", "loc-2"]))).toBe("/app/schedule?error=ACCESS_DENIED");
  expect(f.published).toEqual([]);
});

it('reviews the held location warning and publishes the draft plus held changes together from the all-locations roster', async () => {
 const data=form(['loc-2']);data.set('includeHeldChanges','yes');data.set('rosterReturn','/app/schedule?week=2026-10-26&by=person');
 f.warnings['loc-1']=true;
 expect(await run(data)).toContain('rosterReturn=%2Fapp%2Fschedule%3Fweek%3D2026-10-26%26by%3Dperson#publish-review');
 expect(f.events).not.toContain('combined:loc-2');
 data.set('confirmWarnings','yes');
 expect(await run(data)).toBe('/app/schedule?week=2026-10-26&by=person&published=all');
 expect(f.events.filter(event=>event.startsWith('combined:'))).toEqual(['combined:loc-2']);
});

it('keeps the reviewed location on warning redirects and refuses attempts to widen the publish', async () => {
  const view = '/app/schedule?week=2026-10-26&location=loc-2';
  const scoped = (locations: string[], combined = false) => {
    const data = form(locations);
    data.set('rosterReturn', view);
    if (combined) data.set('includeHeldChanges', 'yes');
    return data;
  };
  expect(await run(scoped(['loc-2', 'loc-3']))).toBe('/app/schedule?error=INVALID_PUBLISH');
  expect(await run(scoped(['loc-2'], true))).toBe('/app/schedule?error=INVALID_PUBLISH');
  f.warnings['loc-2'] = true;
  expect(await run(scoped(['loc-2']))).toContain('review=1&location=loc-2');
  const data = scoped(['loc-2']);
  data.set('confirmWarnings', 'yes');
  expect(await run(data)).toBe(`${view}&published=loc-2`);
  expect(f.published).toEqual(['loc-2']);
});

it('reads current publication statuses when a second reviewer has already published a selected draft', async () => {
  f.alreadyPublished.add('loc-1');
  const data = form(['loc-1', 'loc-2'], true);
  data.set('rosterReturn', '/app/schedule?week=2026-10-26&by=person');
  const result = await run(data);
  expect(f.published).toEqual(['loc-2']);
  expect(result).toBe('/app/schedule/publish?week=2026-10-26&check=1&rosterReturn=%2Fapp%2Fschedule%3Fweek%3D2026-10-26%26by%3Dperson');
});
