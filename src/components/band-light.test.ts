// Web catch-up, gap 1 (Dec 9, 2026): the Employee band follows the time of day, as on the iPhone (Depth.swift).
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "@rstest/core";
import {bandLightAt, bandLightSource} from "./band-light";

const css = readFileSync(join(__dirname, "band-light.css"), "utf8");

describe("bandLightAt", () => {
  it("is morning from 5:00 to 10:59, day from 11:00 to 16:59 and night otherwise, as on the iPhone", () => {
    expect([0, 4, 5, 10, 11, 16, 17, 23].map(bandLightAt)).toEqual(["night", "night", "morning", "morning", "day", "day", "night", "night"]);
  });
});

describe("the head script", () => {
  const run = (hour: number, override?: string, allow = false) => {
    const root = {dataset: {} as Record<string, string>};
    const RealDate = Date;
    const fakeDate = class extends RealDate { getHours() { return hour; } } as DateConstructor;
    const session = {getItem: (key: string) => key === "nv-band-light" ? override ?? null : null};
    new Function("document", "Date", "sessionStorage", bandLightSource(allow))({documentElement: root}, fakeDate, session);
    return root.dataset.nvLight;
  };
  it("marks the root before paint, and leaves the approved day band unmarked", () => {
    expect(run(6)).toBe("morning");
    expect(run(13)).toBeUndefined();
    expect(run(21)).toBe("night");
  });
  it("lets development builds pick a light for screenshots, and ignores the override otherwise", () => {
    expect(run(13, "night", true)).toBe("night");
    expect(run(13, "night", false)).toBeUndefined();
    expect(run(21, "bogus", true)).toBe("night");
  });
});

describe("band-light.css", () => {
  it("changes only the Employee shell's band, and only by morning and night", () => {
    const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{/g)].map(match => match[1].trim()).filter(text => !text.startsWith("@"));
    expect(selectors).toHaveLength(5);
    for (const selector of selectors) expect(selector).toContain(".app-shell[data-employee-mobile]");
    expect(css).not.toMatch(/data-nv-light="day"/);
  });
  it("drops the glows under increased contrast and reduced transparency", () => {
    expect(css).toMatch(/@media \(prefers-contrast: more\), \(prefers-reduced-transparency: reduce\) \{\s*html\[data-nv-light\] \.app-shell\[data-employee-mobile\] \{ --b-band: var\(--b-band-ramp\); \}/);
  });
});
