// Web catch-up, gap 3 (Dec 9, 2026): where the adopted drawings show, and where they never do.
import {createElement, type ComponentProps} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it, rs} from "@rstest/core";

rs.mock("next/link", () => ({default: ({href, children, prefetch: _prefetch, ...props}: ComponentProps<"a"> & {prefetch?: boolean}) => createElement("a", {href, ...props}, children)}));
rs.mock("next/navigation", () => ({useRouter: () => ({refresh: () => {}, push: () => {}, replace: () => {}}), usePathname: () => "/app"}));
const {BState} = await import("../owner-b/b-kit");
const {allCaughtUp} = await import("./art/all-caught-up");
const {offline} = await import("./art/offline");

const root = join(__dirname, "../../..");
const source = (path: string) => readFileSync(join(root, path), "utf8");

describe("the state card's drawing", () => {
  it("takes the icon's place on a confirmed empty, offline or paused card, centred over the title", () => {
    const empty = renderToStaticMarkup(<BState kind="empty" art={allCaughtUp} title="You’re all set" line="Nothing needs you right now." />);
    expect(empty).toContain('data-art="all-caught-up"');
    expect(empty).toContain('<svg class="nv-drawing b-statecard__art" data-drawing="all-caught-up"');
    expect(empty).not.toContain("b-ico");
    expect(renderToStaticMarkup(<BState kind="offline" art={offline} title="You’re offline" />)).toContain('data-drawing="offline"');
  });
  it.each(["loading", "failed", "locked", "done"] as const)("never draws on a %s card, even when one is passed", kind => {
    const out = renderToStaticMarkup(<BState kind={kind} art={allCaughtUp} title="Title" />);
    expect(out).not.toContain("nv-drawing");
    expect(out).not.toContain("data-art");
  });
});

describe("the placements", () => {
  it.each([
    ["src/components/owner-b/inbox-b.tsx", "allCaughtUp", 'exact && filter === "all"'],
    ["src/components/owner-b/inbox-b.tsx", "offlineArt", 'kind="offline" art={offlineArt}'],
    ["src/components/time-off-waiting-list.tsx", "allCaughtUp", "art={allCaughtUp}"],
    ["src/components/manager-shift-requests.tsx", "allCaughtUp", "art={allCaughtUp}"],
    ["src/app/app/exchange/open-shifts/open-shift-board.tsx", "noOpenShifts", "art={reserved.length || state.result ? undefined : noOpenShifts}"],
    ["src/components/notifications-manager-b.tsx", "nothingYet", "filter !== 'unread' && ready?.coverage !== 'partial' ? nothingYet"],
    ["src/components/employee-directory.tsx", "firstSetup", "art={firstSetup}"],
    ["src/components/employee-b/requests-b.tsx", "nothingWaiting", "art={nothingWaiting}"],
    ["src/components/employee-b/requests-b.tsx", "noOpenShifts", "art={noOpenShifts}"],
    ["src/components/employee-b/messages-b.tsx", "nothingYet", "list.tab !== 'unread' && !list.partial ? <Drawing art={nothingYet}/>"],
    ["src/components/employee-b/schedule-b.tsx", "emptyWeekArt", "list.empty && list.emptyWeek ? <BEmpty art={emptyWeekArt}"],
    ["src/app/app/schedule/page.tsx", "emptyWeek", 'weekPhase === "fill" && counts && !counts.published && !counts.drafts && !params.error ? <Moment art={emptyWeek}'],
    ["src/components/clocker-paused.tsx", "paused", "unavailable ? null : <Drawing art={paused}"],
    ["src/app/app/billing/page.tsx", "paused", "pausedByGate?<Drawing art={paused}"],
  ])("%s shows %s only in its confirmed state", (path, _art, guard) => {
    expect(source(path)).toContain(guard);
  });
  it("puts the offline drawing in the offline fallback page, self-contained and decorative", () => {
    const page = source("public/fuel-portal-offline.html");
    const art = source("src/components/illustrations/art/offline.ts");
    const markup = art.slice(art.indexOf("markup: `") + 9, art.lastIndexOf("`"));
    expect(page).toContain(`<svg class="art" data-drawing="offline" viewBox="0 0 240 200" aria-hidden="true" focusable="false">${markup}</svg>`);
    expect(page.indexOf("NEVORA_DRAWING_START")).toBeLessThan(page.indexOf("<h1>You’re offline</h1>"));
    expect(page).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{ \.art \{ animation:/);
  });
});
