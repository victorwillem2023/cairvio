import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

for (const phase of ['prototype', 'production']) test(`cairvio session --finish records shipment metrics and kit version in standalone mode (${phase})`, t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-ship-record-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;

  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  const origin = join(dir, 'origin.git');
  mkdirSync(origin, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  mkdirSync(join(app, '.cairvio'), { recursive: true });
  git(app, 'init', '-q', '-b', 'main');
  git(app, 'config', 'core.autocrlf', 'false');
  git(app, 'config', 'user.name', 'Fixture');
  git(app, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(app, '.cairvio/levels.json'), JSON.stringify({ phase, process: { review: 'never' } }, null, 2) + '\n');
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: [],
    commands: { test: 'node --version', testFiles: 'node --test', typecheck: 'node --version' },
    session: { prefix: 'app' },
  }, null, 2) + '\n');
  writeFileSync(join(app, '.gitignore'), '.env\n');
  writeFileSync(join(app, 'src/index.ts'), 'export const ok = 1;\n');
  writeFileSync(join(app, 'tests/index.test.ts'), 'export {};\n');
  git(app, 'add', '-A');
  git(app, 'commit', '-qm', 'init');
  git(app, 'remote', 'add', 'origin', origin);
  git(app, 'push', '-q', '-u', 'origin', 'main');

  const cli = (args, cwd = app) => spawnSync(process.execPath, [bin, '--project', cwd, ...args], {
    cwd, env, encoding: 'utf8', windowsHide: true,
  });

  // Start a session worktree
  const start = cli(['session', 'demo', '--approved']);
  assert.equal(start.status, 0, start.stdout + start.stderr);
  const worktree = join(dir, 'app-demo');
  assert.equal(existsSync(worktree), true, 'session worktree should exist');

  // Make a docs change in the session worktree
  writeFileSync(join(worktree, 'README.md'), '# Demo\nShipped feature note.\n');
  git(worktree, 'add', 'README.md');
  git(worktree, 'commit', '-qm', 'Docs: add feature note');

  // production asks for the whole suite, and the quick gate of the finish must not write over that pass
  if (phase === 'production') { const gate = cli(['gate', '--ship'], worktree); assert.equal(gate.status, 0, gate.stdout + gate.stderr); }

  // Finish the session (standalone mode: no workflow/ folder exists)
  const finish = cli(['session', '--finish', 'demo', '--subject', 'Docs: add feature note'], app);
  assert.equal(finish.status, 0, finish.stdout + finish.stderr);
  assert.doesNotMatch(finish.stderr, /Shipment metrics unavailable/);

  // Verify workflow-shipped.jsonl was written with the record and Cairvio version
  const shippedPath = join(app, '.git', 'workflow-shipped.jsonl');
  assert.equal(existsSync(shippedPath), true, 'workflow-shipped.jsonl should be written on --finish');
  const lines = readFileSync(shippedPath, 'utf8').trim().split('\n').filter(Boolean);
  assert.equal(lines.length, 1);
  const rec = JSON.parse(lines[0]);
  assert.equal(rec.topic, 'demo');
  assert.equal(rec.kit, version);
  assert.ok(rec.lines > 0);
  assert.ok(rec.files.includes('README.md'));
});
