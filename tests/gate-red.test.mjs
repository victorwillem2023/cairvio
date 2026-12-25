// A run of the checks that fails takes back what passed before on the same files, so nothing is finished while the newest checks are red.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';

/** A project with a session on changed code. `red()` makes its typecheck fail from outside the project: the files stay the same. */
function session(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-red-'))), main = join(root, 'shop'), side = join(root, 'shop-feat'), flag = join(root, 'red');
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, CAIRVIO_HOME: join(root, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI; delete env.NODE_TEST_CONTEXT;
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', windowsHide: true, stdio: 'pipe' }).trim();
  const kit = (cwd, ...a) => { const r = spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), ...a], { cwd, env, encoding: 'utf8', windowsHide: true }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
  mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main'); git(main, 'config', 'user.name', 'T'); git(main, 'config', 'user.email', 't@example.invalid'); git(main, 'config', 'core.autocrlf', 'false');
  writeFileSync(join(main, 'check.cjs'), `process.exit(require('fs').existsSync(${JSON.stringify(flag)}) ? 1 : 0);\n`);
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node -e "process.exit(0)"', typecheck: 'node check.cjs' } }, null, 2));
  writeFileSync(join(main, 'open.ts'), 'export const days = 6;\n');
  git(main, 'add', '-A'); git(main, 'commit', '-qm', 'start'); git(main, 'worktree', 'add', '-q', '-b', 'feat', side);
  writeFileSync(join(side, 'open.ts'), 'export const days = 7;\n');
  return { main, side, git, kit, red: () => writeFileSync(flag, ''), green: () => rmSync(flag, { force: true }), finish: () => kit(main, 'session', '--finish', 'feat', '--subject', 'Shop: open on Sunday') };
}

test('checks that failed after they passed on the same files stop the finish', (t) => {
  const { main, side, git, kit, red, green, finish } = session(t), before = git(main, 'rev-parse', 'main');
  const first = kit(side, 'gate', '--all');
  assert.ok(first.ok, first.out);
  red();
  assert.equal(kit(side, 'gate', '--fresh').ok, false);
  assert.doesNotMatch(kit(side, 'gate', '--all').out, /not run again/, 'the pass from before is gone');
  const f = finish();
  assert.equal(f.ok, false, f.out);
  assert.match(f.out, /The quick gate fails/, 'it stops on the checks, and not only on the review');
  assert.equal(git(main, 'rev-parse', 'main'), before, 'main stays as it was');
  green();
  const g = finish();
  assert.match(g.out, /gate passed[\s\S]*Review pending \(review\)/, 'with green checks only the review is left');
});

test('a quick run that passes keeps the pass of every test on the same files', (t) => {
  const { side, kit, red, finish } = session(t);
  assert.ok(kit(side, 'gate', '--all').ok);
  assert.ok(kit(side, 'gate', '--fresh').ok);
  assert.match(kit(side, 'gate', '--all').out, /not run again/);
  // other files that fail say nothing about these
  writeFileSync(join(side, 'more.ts'), 'export const more = 1;\n'); red();
  assert.equal(kit(side, 'gate').ok, false);
  rmSync(join(side, 'more.ts'));
  assert.match(finish().out, /not run again/);
});
