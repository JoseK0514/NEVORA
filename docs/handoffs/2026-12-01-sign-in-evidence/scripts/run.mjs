// Wrapper: owned loopback PostgreSQL cluster, then the picker QA script. Fictional data only.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
const bin = '/usr/lib/postgresql/16/bin';
const port = await new Promise(r => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const owned = mkdtempSync(join(tmpdir(), 'nevora-picker-qa-')), data = join(owned, 'data'), marker = randomBytes(16).toString('hex');
const run = (n, a) => { const r = spawnSync('runuser', ['-u', 'postgres', '--', join(bin, n), ...a], { encoding: 'utf8' }); if (r.status !== 0) throw Error(n + ': ' + r.stderr); };
let code = 1;
spawnSync('chown', ['-R', 'postgres:postgres', owned]);
spawnSync('chmod', ['755', owned]);
try {
  run('initdb', ['-D', data, '-U', 'nevora_test', '--auth-local=trust', '--auth-host=trust', '--encoding=UTF8', '--no-locale']);
  run('pg_ctl', ['-D', data, '-l', join(owned, 'pg.log'), '-w', 'start', '-o', `-h 127.0.0.1 -p ${port} -k ${owned}`]);
  const env = { ...process.env, NODE_ENV: 'test', FUEL_TEST_DATABASE_URL: `postgresql://nevora_test@127.0.0.1:${port}/nevora_exchange_test_c1_${marker.slice(0, 12)}`, FUEL_TEST_ALLOW_DESTRUCTIVE_TEARDOWN: 'yes', NEVORA_PLAYWRIGHT_RUNTIME_PACKAGE: '/opt/node22/lib/node_modules/playwright/package.json' };
  delete env.DATABASE_URL;
  const r = spawnSync(process.execPath, ['--import', './scripts/qa-server-context.mjs', '--import', 'tsx', process.argv[2]], { env, stdio: 'inherit', cwd: process.env.QA_CWD || '/home/user/NEVORA' });
  code = r.status ?? 1;
} finally {
  try { run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']); } catch {}
  rmSync(owned, { recursive: true, force: true });
}
process.exit(code);
