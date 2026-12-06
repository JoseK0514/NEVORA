import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(root + '/package.json');
const {build} = require('esbuild');
const {chromium, webkit} = createRequire(root + '/tools/ci-browser-runtime/package.json')('playwright');
const out = process.argv[2];
assert(out, 'Supply an external evidence JSON path');
const bundle = await build({
  stdin: {
    contents: `
import React, {useRef, useState, useCallback} from 'react';
import {createRoot} from 'react-dom/client';
import {NotificationPreview} from './src/components/notification-preview';
function App() {
  const trigger = useRef(null),
    [ready, setReady] = useState(null),
    [issue, setIssue] = useState(undefined),
    [pending, setPending] = useState(true);
  const change = useCallback(() => {}, []);
  window.ready = () =>
    setReady({
      coverage: 'complete',
      timeZone: 'UTC',
      items: Array.from({length: 4}, (_, i) => ({
        id: String(i),
        href: '#notice',
        at: '2026-11-29T12:00:00Z',
        label:
          'Fictional notification with longer text to exercise wrapping and content resizing ' +
          i,
        reviewState: 'unread',
      })),
    });
  const fulfill = window.ready;
  window.ready = () => {
    fulfill();
    setPending(false);
    setIssue(undefined);
  };
  window.fail = () => {
    setReady(null);
    setPending(false);
    setIssue('failed');
  };
  return (
    <>
      <button
        ref={trigger}
        popoverTarget="preview"
        style={{position: 'fixed', right: 20, top: 100}}
      >
        Notifications
      </button>
      <NotificationPreview
        id="preview"
        trigger={trigger}
        ready={ready}
        refreshing={pending}
        issue={issue}
        onRetry={() => {
          window.retryCount = (window.retryCount || 0) + 1;
          setPending(true);
        }}
        onOpenChange={change}
        pathname="/profile"
      />
    </>
  );
}
createRoot(document.getElementById('app')).render(<App />);
`,
    resolveDir: root,
    loader: 'tsx',
  },
  bundle: true,
  write: false,
  outdir: '/tmp/nevora-preview-check',
  format: 'iife',
  jsx: 'automatic',
  loader: {'.css': 'local-css'},
  plugins: [
    {
      name: 'fixture-boundaries',
      setup(b) {
        b.onResolve({filter: /navigation-link$/}, () => ({path: 'link', namespace: 'fixture'}));
        b.onResolve({filter: /notification-inbox$/}, () => ({path: 'words', namespace: 'fixture'}));
        b.onLoad({filter: /.*/, namespace: 'fixture'}, (args) => ({
          contents:
            args.path === 'link'
              ? "import React from 'react';export function NavigationLink({prefetch,...props}){return <a {...props}/>}"
              : "export function rowText(item){return {title:item.label,detail:'Fictional current notice'}}",
          loader: 'jsx',
          resolveDir: root,
        }));
      },
    },
  ],
});
const js = bundle.outputFiles.find((f) => f.path.endsWith('.js')).text,
  css = bundle.outputFiles.find((f) => f.path.endsWith('.css')).text;
const server = createServer((req, res) => {
  res.setHeader(
    'Content-Type',
    req.url === '/app.js' ? 'text/javascript' : req.url === '/app.css' ? 'text/css' : 'text/html',
  );
  res.end(
    req.url === '/app.js'
      ? js
      : req.url === '/app.css'
        ? css
        : '<html><head><link rel="stylesheet" href="/app.css"><style>:root{--b-line:#ccc;--b-on-band:white;--b-ink:#222;--b-radius-menu:12px;--b-type-body-sm:14px;--design-font-body:Arial}body{font:14px Arial;height:1500px}</style></head><body><div id="app"></div><script src="/app.js"></script></body></html>',
  );
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const results = [];
try {
  for (const [name, type] of Object.entries({chromium, webkit})) {
    const browser = await type.launch();
    try {
      const page = await browser.newPage({viewport: {width: 768, height: 800}});
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(() => {
        const Native = ResizeObserver;
        window.ro = [];
        window.ResizeObserver = class extends Native {
          constructor(callback) {
            super((entries, observer) => {
              const before = entries.map((e) => ({
                preview: e.target.hasAttribute('data-notification-preview'),
                height: e.target.getBoundingClientRect().height,
                width: e.target.getBoundingClientRect().width,
              }));
              callback(entries, observer);
              const after = entries.map((e) => ({
                height: e.target.getBoundingClientRect().height,
                width: e.target.getBoundingClientRect().width,
              }));
              window.ro.push({before, after});
            });
          }
        };
      });
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.getByRole('button', {name: 'Notifications', exact: true}).click();
      await page.locator('[data-notification-preview]:popover-open').waitFor();
      assert(
        await page.locator('#preview-title').evaluate((e) => e === document.activeElement),
        'Opening announces the visible heading',
      );
      await page.keyboard.press('Tab');
      assert(
        await page
          .getByRole('button', {name: 'Close notifications', exact: true})
          .evaluate((e) => e === document.activeElement),
      );
      await page.keyboard.press('Tab');
      assert(
        await page
          .getByRole('link', {name: 'See all', exact: true})
          .evaluate((e) => e === document.activeElement),
      );
      await page.keyboard.press('Escape');
      assert(
        await page
          .getByRole('button', {name: 'Notifications', exact: true})
          .evaluate((e) => e === document.activeElement),
      );
      await page.getByRole('button', {name: 'Notifications', exact: true}).click();
      await page.evaluate(() => window.ready());
      await page.locator('[data-notification-preview] li').first().waitFor();
      await page.locator('#preview-title').focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert(
        await page
          .locator('[data-notification-preview] li a')
          .first()
          .evaluate((e) => e === document.activeElement),
      );
      await page.evaluate(() => window.fail());
      await page.getByRole('button', {name: 'Try again', exact: true}).click();
      const retry = page.getByRole('button', {name: 'Trying again…', exact: true});
      await retry.waitFor();
      assert.equal(await retry.evaluate((button) => button.disabled), true);
      assert.equal(await retry.getAttribute('aria-busy'), 'true');
      assert.equal(await retry.getAttribute('aria-disabled'), 'true');
      await retry.evaluate((element) => element.click());
      assert.equal(
        await page.evaluate(() => window.retryCount),
        1,
        'Pending retry never repeats the operation',
      );
      assert(await page.locator('#preview-title').evaluate((e) => e === document.activeElement));
      await page.getByRole('status').filter({hasText: 'Loading notifications'}).waitFor();
      await page.evaluate(() => window.ready());
      await page.locator('[data-notification-preview] li').first().waitFor();
      assert(
        await page.locator('#preview-title').evaluate((e) => e === document.activeElement),
        'Successful retry preserves focus on surviving heading',
      );
      for (const size of [
        {width: 320, height: 300},
        {width: 768, height: 400},
        {width: 1024, height: 800},
      ]) {
        await page.setViewportSize(size);
        await page.waitForTimeout(100);
        const box = await page.locator('[data-notification-preview]').boundingBox();
        assert(
          box.x >= 0 &&
            box.y >= 0 &&
            box.x + box.width <= size.width + 1 &&
            box.y + box.height <= size.height + 1,
          'preview remains in viewport',
        );
      }
      await page.getByRole('button', {name: 'Close notifications', exact: true}).click();
      assert(
        await page
          .getByRole('button', {name: 'Notifications', exact: true})
          .evaluate((e) => e === document.activeElement),
      );
      const observations = await page.evaluate(() => window.ro);
      results.push({
        engine: name,
        checks: [
          'initial heading focus',
          'Tab reaches Close then See all while pending',
          'Tab reaches first notice when ready',
          'Escape restores bell focus',
          'held retry announces loading and Trying again with aria-busy/disabled',
          'pending retry ignores duplicate activation',
          'success retains heading focus',
          'pending-to-ready resize stays inside three viewport bounds',
          'Close restores bell focus',
        ],
        errors,
        observations,
        resizeWrites: observations.filter((r) =>
          r.before.some(
            (b, i) => b.preview && (b.height !== r.after[i].height || b.width !== r.after[i].width),
          ),
        ).length,
      });
    } finally {
      await browser.close();
    }
  }
} finally {
  await new Promise((r) => server.close(r));
  await writeFile(out, JSON.stringify(results, null, 2));
}
console.log(
  JSON.stringify(results.map(({engine, errors, resizeWrites}) => ({engine, errors, resizeWrites}))),
);

for (const result of results) {
  assert.deepEqual(result.errors, [], result.engine + ' has no runtime errors');
  assert.equal(
    result.resizeWrites,
    0,
    result.engine + ' never resizes the observed preview inside its ResizeObserver callback',
  );
}
