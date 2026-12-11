/* global OfflineJournal */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const require = createRequire(process.env.NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE ?? resolve('tools/ci-browser-runtime/package.json'));
const { chromium, webkit } = require('playwright');
const { outputFiles: [bundle] } = await build({
  entryPoints: ['src/lib/clocker/offline-journal.browser.ts'],
  bundle: true, format: 'iife', globalName: 'OfflineJournal', write: false,
});

const server = createServer((request, response) => {
  if (request.url === '/journal.js') {
    response.setHeader('Content-Type', 'text/javascript');
    response.end(bundle.contents);
    return;
  }
  response.setHeader('Content-Type', 'text/html');
  response.end('<!doctype html><title>Offline journal checkpoint</title><script src="/journal.js"></script>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  for (const [name, engine] of Object.entries({ chromium, webkit })) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      await page.goto('http://127.0.0.1:' + server.address().port);
      const observed = await page.evaluate(async () => {
        const location = 'partial-sync-fixture';
        const subject = 'a'.repeat(64);
        const person = { selection: 'b'.repeat(64), displayName: 'Fictional Avery' };
        const principal = OfflineJournal.offlinePickerPrincipal(person.selection);
        const pin = '0123';
        const now = new Date().toISOString();
        const ids = Array.from({ length: 3 }, () => crypto.randomUUID());
        const entry = { id: 'canonical-entry', locationId: 'owned-site', clockInAt: now, status: 'CLOCKED_IN', version: 1 };
        const command = (index, action, entryId = null) => ({
          commandId: ids[index], action,
          expected: {
            revision: index, timeEntryId: entryId, timeEntryVersion: entryId ? 1 : null,
            breakEntryId: null, breakEntryVersion: null,
          },
        });
        const sent = [];
        let interrupted = true;
        const transport = async (_, request) => {
          const input = JSON.parse(request.body);
          if (input.operation === 'grant') return Response.json({
            state: 'ready', grant: 'sealed-fixture', subject, serverNow: now,
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
            snapshot: { revision: 0, entry: null, break: null }, allowedActions: ['CLOCK_IN'], breakTypes: [],
          });
          const saved = input.command;
          sent.push(saved.commandId);
          if (interrupted && saved.commandId !== ids[0]) throw Error('Connection lost after the first receipt');
          const reviewed = saved.commandId === ids[2];
          return Response.json({
            state: reviewed ? 'review_required' : 'recorded',
            receipt: {
              commandId: saved.commandId, recordedOffline: true,
              ...(reviewed ? {} : { snapshot: { revision: saved.expected.revision + 1,
                entry: saved.action === 'CLOCK_IN' ? entry : null, break: null } }),
            },
          });
        };

        let journal = await OfflineJournal.openOfflineClockerJournal(location, transport);
        await journal.rememberVerifiedPin(principal, pin, subject, person);
        const roster = await journal.pickerEntries();
        const initial = await journal.verify(principal, pin);
        await journal.save(initial, command(0, 'CLOCK_IN'));
        await journal.save(initial, command(1, 'CLOCK_OUT', ids[0]));
        const partial = await journal.sync();
        journal.close();

        journal = await OfflineJournal.openOfflineClockerJournal(location, transport);
        const reopened = await journal.verify(principal, pin);
        const saved = await journal.save(reopened, command(2, 'CLOCK_IN'));
        interrupted = false;
        const retried = await journal.sync();
        const stopped = await journal.verify(principal, pin);
        journal.close();
        return {
          roster, person, ids, entry, partial, retried, stopped, sent,
          snapshot: reopened.capture.snapshot, pending: reopened.pending, saved: saved.command,
        };
      });
      assert.deepEqual(observed.roster, [observed.person]);
      assert.equal(observed.partial.remaining, 1);
      assert.equal(observed.snapshot.revision, 1);
      assert.deepEqual(observed.snapshot.entry, observed.entry);
      assert.deepEqual(observed.pending.map(command => command.commandId), [observed.ids[1]]);
      assert.equal(observed.saved.expected.revision, 2);
      assert.equal(observed.saved.previousCommandId, observed.ids[1]);
      assert.equal(observed.saved.elapsedSinceGrantMs, null);
      assert.deepEqual(observed.sent, [observed.ids[0], observed.ids[1], observed.ids[1], observed.ids[2]]);
      assert.equal(observed.retried.remaining, 0);
      assert.equal(observed.stopped.state, 'reconnect_required');
      console.log(`${name}: offline picker, partial sync checkpoint, exact replay, and held-chain stop passed`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await new Promise(resolve => server.close(resolve));
}
