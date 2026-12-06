// Component-level browser regression: real hydrated finder, controlled delayed transport.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const root = process.cwd(), out = process.argv[2];
assert(out, "Provide an external evidence directory");
await mkdir(out, { recursive: true });
const { build } = createRequire(root + "/package.json")("esbuild");
const { chromium, webkit } = createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE ?? root + "/tools/ci-browser-runtime/package.json")("playwright");
const bundle = await build({ stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {CommandFinder} from './src/components/command-finder';window.fetch=()=>new Promise(resolve=>{window.finishFinder=()=>resolve({ok:true,json:async()=>({state:'ready',people:[{id:'FIND-QA',name:'Fictional Finder Person',role:'EMPLOYEE'}],locations:[]})});});createRoot(document.getElementById('app')).render(<CommandFinder role="OWNER"/>);`, resolveDir: root, loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic", plugins: [{ name: "fixture", setup(b) {
  b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "fixture" }));
  b.onResolve({ filter: /kit\/use-discard-guard$/ }, () => ({ path: "guard", namespace: "fixture" }));
  b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({ contents: a.path === "nav" ? `export const usePathname=()=>'/app';export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({push:href=>window.destination=href});` : `export const leaveWithDiscardGuard=run=>run();`, loader: "js" }));
} }] });
const server = createServer((req, res) => {
  res.setHeader("Content-Type", "text/html");
  res.end(`<html><body><div class="app-shell"><div id="app"></div></div><script>${bundle.outputFiles[0].text}<\/script></body></html>`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const rows = [];
let failed = false;
try {
  for (const [engine, type] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await type.launch();
    try {
      for (const width of [1440, 390]) for (const interrupt of ["offline", "session-ended"]) {
        const context = await browser.newContext({ viewport: { width, height: 1e3 } });
        const page = await context.newPage();
        const row = { engine, width, interrupt, status: "pending" };
        rows.push(row);
        try {
          await page.goto("http://127.0.0.1:" + server.address().port);
          await page.getByRole("button", { name: "Search", exact: true }).click();
          await page.getByRole("combobox").fill("Fictional Finder");
          await page.waitForFunction(() => typeof window.finishFinder === "function");
          await page.evaluate((interrupt2) => {
            if (interrupt2 === "offline") {
              Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
              window.dispatchEvent(new Event("offline"));
            } else window.dispatchEvent(new Event("nevora:session-ended"));
            window.finishFinder();
          }, interrupt);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          row.text = await page.locator("body").innerText();
          row.people = await page.locator("[role=option][data-group=People]").count();
          row.dialogOpen = await page.locator("dialog").evaluate((e) => e.open);
          await page.screenshot({ path: out + "/" + engine + "-" + width + "-" + interrupt + ".png" });
          assert.equal(row.people, 0, "Retired read must never restore private search people");
          if (interrupt === "offline") {
            assert.match(row.text, /offline/i);
            await page.evaluate(() => {window.previousFinder=window.finishFinder;Object.defineProperty(navigator,'onLine',{configurable:true,value:true});window.dispatchEvent(new Event('online'));});
            await page.waitForFunction(()=>window.finishFinder!==window.previousFinder);
            await page.evaluate(()=>window.finishFinder());
            await page.locator('[role=option][data-group=People]').waitFor();
            row.freshReconnect=true;
          } else {
            assert.equal(row.dialogOpen, false);
            await page.getByRole('button',{name:'Search',exact:true}).click();
            assert.equal(await page.locator('dialog').evaluate(e=>e.open),false,'Ended session cannot reopen a private search');
          }
          row.status = "passed";
        } catch (e) {
          row.status = "failed";
          row.error = String(e);
          failed = true;
        } finally {
          await context.close();
        }
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await new Promise((r) => server.close(r));
  await writeFile(out + "/report.json", JSON.stringify({ kind: "synthetic hydrated actual-component lifetime check; mocked finder transport and router boundaries", rows }, null, 2));
}
if (failed) process.exitCode = 1;
console.log(JSON.stringify(rows.map(({ engine, width, interrupt, status }) => ({ engine, width, interrupt, status }))));
