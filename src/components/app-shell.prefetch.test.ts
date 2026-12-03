import { readFileSync } from "node:fs";
import { expect, it } from '@rstest/core';

// Load the full destination on intent and expose a separate pending mark while it loads.
it("prefetches the Quiet tab bar's destinations and marks a pending navigation", () => {
  const source = readFileSync(new URL("./app-shell.tsx", import.meta.url), "utf8");
  const quietTabs = source.slice(source.indexOf("{mobileTabs.map((item) => {"), source.indexOf("</nav>", source.indexOf("{mobileTabs.map((item) => {")));
  // Gap closure (Nov 23, 2026): in full, but on intent (touch start, pointer, focus), not on sight.
  expect(quietTabs).toMatch(/<Link\s+key=\{item\.href\}\s+href=\{item\.href\}[\s\S]*?\bintent="full"/);
  expect(quietTabs).not.toMatch(/^\s*prefetch\s*$/m);
  // Direction B for Leads (Nov 8, 2026): the Lead's More tab is gone (More opens from the avatar, which prefetches it), so
  // the tab bar has one pending mark, on its tabs.
  expect(source).toMatch(/<Link href="\/app\/more" prefetch className="c-top-avatar"/);
  expect(quietTabs.match(/<TabPending \/>/g)).toHaveLength(1);
});

it("prefetches the sidebar's destinations on intent, not on sight", () => {
  const source = readFileSync(new URL("./app-shell.tsx", import.meta.url), "utf8");
  const sidebar = source.slice(source.indexOf("{group.items.map((item) => {"), source.indexOf("</nav>", source.indexOf("{group.items.map((item) => {")));
  expect(sidebar).toMatch(/<Link\s+key=\{item\.href\}\s+href=\{item\.href\}\s+intent="auto"/);
});

it.each([
  "../app/app/corp-shell.css",
  "../app/app/quiet-shell.css",
  "./employee-mobile/mobile.css",
])("keeps pending navigation separate from the selected tab in %s", (stylesheet) => {
  const css = readFileSync(new URL(stylesheet, import.meta.url), "utf8");
  const prematureHighlight = css.match(/[^{}]*mobile-nav-pending[^{}]*\{/g)?.filter((selector) => selector.includes(".mobile-nav-link"));
  expect(prematureHighlight ?? []).toEqual([]);
});
