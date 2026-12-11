// Web catch-up, gap 3 (Dec 9, 2026): the ten adopted drawings replace the web's six thin ones.
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it, rs} from "@rstest/core";

rs.mock("./moment.css", () => ({}));

import {Drawing, Moment} from "./index";
import {allCaughtUp} from "./art/all-caught-up";
import {emptyWeek} from "./art/empty-week";
import {firstSetup} from "./art/first-setup";
import {hoursApproved} from "./art/hours-approved";
import {noOpenShifts} from "./art/no-open-shifts";
import {nothingWaiting} from "./art/nothing-waiting";
import {nothingYet} from "./art/nothing-yet";
import {offline} from "./art/offline";
import {paused} from "./art/paused";
import {timeOffApproved} from "./art/time-off-approved";

const ALL = [allCaughtUp, emptyWeek, firstSetup, hoursApproved, noOpenShifts, nothingWaiting, nothingYet, offline, paused, timeOffApproved];

const artDir = join(__dirname, "art");
const modules = readdirSync(artDir).filter(file => file.endsWith(".ts"));
const css = readFileSync(join(__dirname, "moment.css"), "utf8");

describe("the adopted set", () => {
  it("has the ten drawings of the brief", () => {
    expect(modules.map(file => file.replace(/\.ts$/, "")).sort()).toEqual(["all-caught-up", "empty-week", "first-setup", "hours-approved",
      "no-open-shifts", "nothing-waiting", "nothing-yet", "offline", "paused", "time-off-approved"]);
  });
  it.each(ALL.map(art => [art.name, art] as const))("%s carries the accent as currentColor and a wash, and nothing that runs or links", (name, art) => {
    expect(modules).toContain(`${name}.ts`);
    expect(art.markup).not.toMatch(/#0B6E69/i);
    expect(art.markup).toContain("currentColor");
    expect(art.markup).toContain('<g class="wash">');
    expect(art.markup).not.toMatch(/<script|href=|\son[a-z]+=|<foreignObject|<svg/i);
  });
});

describe("Drawing and Moment", () => {
  it("draws one decorative drawing beside a real title, line and action", () => {
    const html = renderToStaticMarkup(createElement(Moment, {art: allCaughtUp, title: "You’re all caught up", action: createElement("a", {href: "/app"}, "Back to Home")}, "Nothing needs you right now."));
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html).toMatch(/<svg class="nv-drawing" data-drawing="all-caught-up" viewBox="0 0 240 200" aria-hidden="true" focusable="false">/);
    expect(html).toContain('<h2 class="nv-moment__t">You’re all caught up</h2>');
    expect(html).toContain('<p class="nv-moment__l">Nothing needs you right now.</p>');
    expect(html).toContain('<div class="nv-moment__a"><a href="/app">Back to Home</a></div>');
  });
  it("lets the page pick the title's element and announce the moment", () => {
    const html = renderToStaticMarkup(createElement(Moment, {art: allCaughtUp, title: "Nothing waiting", as: "h3", status: true}));
    expect(html).toContain('role="status"');
    expect(html).toContain('<h3 class="nv-moment__t">Nothing waiting</h3>');
    expect(html).not.toContain("nv-moment__l");
  });
  it("takes a class for a page's own placement", () => {
    expect(renderToStaticMarkup(createElement(Drawing, {art: allCaughtUp, className: "x"}))).toContain('class="nv-drawing x"');
  });
});

describe("moment.css", () => {
  it("is the hc version under increased contrast, 96px at 200% text, and still under reduced motion", () => {
    expect(css).toMatch(/@media \(prefers-contrast: more\) \{ \.nv-drawing :is\(\.wash, \.speckle\) \{ display: none; \} \}/);
    expect(css).toMatch(/html\[data-text-step="200"\] \.nv-drawing \{ width: 96px; \}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.nv-drawing \{ animation: nv-drawing-in 400ms/);
    expect(css).toMatch(/from \{ opacity: 0; transform: translateY\(8px\); \}/);
  });
});
