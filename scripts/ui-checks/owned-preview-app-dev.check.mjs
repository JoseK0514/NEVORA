import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import test from 'node:test';
import {trackedApplicationFiles} from './owned-preview-app-dev.mts';

function fixture(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'nevora-preview-inventory-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'});
  git('init', '-q');
  git('config', 'user.email', 'preview@example.invalid');
  git('config', 'user.name', 'Preview test');
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), {recursive: true});
    writeFileSync(join(root, file), 'fixture\n');
  }
  git('add', '.');
  git('-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
  return root;
}

test('mirrors Commerce and migration inputs and rejects their uncommitted changes', t => {
  const files = ['src/proxy.ts', 'services/commerce/access.ts', 'db/migrations/order.ts', 'package.json'];
  const root = fixture(t, files);
  assert.deepEqual(trackedApplicationFiles(root), files.sort());
  writeFileSync(join(root, 'services/commerce/access.ts'), 'changed\n');
  assert.throws(() => trackedApplicationFiles(root), /differs from HEAD/);
  writeFileSync(join(root, 'services/commerce/access.ts'), 'fixture\n');
  writeFileSync(join(root, 'db/migrations/untracked.sql'), 'SELECT 1;\n');
  assert.throws(() => trackedApplicationFiles(root), /Untracked application source/);
});

test('handles a tracked source inventory larger than the default 1 MiB child-process buffer', t => {
  const files = Array.from({length: 11000}, (_, i) => `src/${String(i).padStart(5, '0')}-${'x'.repeat(100)}.ts`);
  const root = fixture(t, files);
  assert.ok(Buffer.byteLength(files.join('\0')) > 1024 * 1024);
  assert.deepEqual(trackedApplicationFiles(root), files.sort());
});
