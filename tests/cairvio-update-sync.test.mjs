import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { packRelease } from '../scripts/pack-cairvio.mjs';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function packMutatedTarball({ outDir, versionOverride, mutate }) {
  const res = packRelease({ outDir, versionOverride });
  if (!mutate) return res;
  const stage = join(outDir, `stage-${versionOverride}`);
  mkdirSync(stage, { recursive: true });
  execFileSync('tar', ['-xzf', res.tarball, '-C', stage], { windowsHide: true });
  mutate(join(stage, 'package'));
  rmSync(res.tarball, { force: true });
  execFileSync('tar', ['-czf', res.tarball, '-C', stage, 'package'], { windowsHide: true });
  rmSync(stage, { recursive: true, force: true });
  const digest = createHash('sha256').update(readFileSync(res.tarball)).digest('hex');
  writeFileSync(`${res.tarball}.sha256`, `${digest}  cairvio-${versionOverride}.tgz\n`);
  return { ...res, sha256: digest };
}

function makeProject(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-upd-sync-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  delete env.NODE_TEST_CONTEXT;
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(join(app, 'package.json'), JSON.stringify({
    name: 'upd-demo',
    private: true,
    type: 'module',
    scripts: { test: 'node --version', typecheck: 'node --version' },
  }, null, 2) + '\n');
  writeFileSync(join(app, 'src/index.ts'), 'export const x = 1;\n');
  writeFileSync(join(app, 'tests/index.test.ts'), 'export {};\n');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');
  const cli = (args) => spawnSync(process.execPath, [bin, '--project', app, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  return { dir, app, env, git, cli };
}

test('update runs sync with new runtime, passes doctor/sync/gate, and one restore undoes both pin and sync', t => {
  const { dir, app, cli } = makeProject(t);
  const distDir = join(dir, 'dist');
  packMutatedTarball({ outDir: distDir, versionOverride: '9.1.0' });
  packMutatedTarball({
    outDir: distDir,
    versionOverride: '9.2.0',
    mutate(pkgRoot) {
      const gluePath = join(pkgRoot, 'src/glue.mjs');
      const src = readFileSync(gluePath, 'utf8');
      writeFileSync(gluePath, src.replace('## Cairvio workflow', '## Cairvio workflow (9.2.0 runtime)'));
    },
  });

  // Init with claude agent and move to 9.1.0 first
  assert.equal(cli(['init', '--agents', 'claude', '--typecheck', 'npm run typecheck']).status, 0);
  const to91 = cli(['update', '--to', '9.1.0', '--from', distDir]);
  assert.equal(to91.status, 0, to91.stdout + to91.stderr);
  assert.doesNotMatch(readFileSync(join(app, 'CLAUDE.md'), 'utf8'), /9\.2\.0 runtime/);

  // Update from 9.1.0 -> 9.2.0: must run 9.2.0's sync automatically
  const to92 = cli(['update', '--to', '9.2.0', '--from', distDir]);
  assert.equal(to92.status, 0, to92.stdout + to92.stderr);
  assert.equal(JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8')).version, '9.2.0');
  assert.match(readFileSync(join(app, 'CLAUDE.md'), 'utf8'), /9\.2\.0 runtime/);

  // doctor, sync --check, and gate must all pass with no extra command
  const doc = cli(['doctor']);
  assert.equal(doc.status, 0, doc.stdout + doc.stderr);
  const sc = cli(['sync', '--check']);
  assert.equal(sc.status, 0, sc.stdout + sc.stderr);
  const g = cli(['gate', '--all']);
  assert.equal(g.status, 0, g.stdout + g.stderr);

  // One cairvio restore must undo BOTH the pin and the sync
  const rb = cli(['restore']);
  assert.equal(rb.status, 0, rb.stdout + rb.stderr);
  assert.equal(JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8')).version, '9.1.0');
  assert.doesNotMatch(readFileSync(join(app, 'CLAUDE.md'), 'utf8'), /9\.2\.0 runtime/);
  const scAfter = cli(['sync', '--check']);
  assert.equal(scAfter.status, 0, scAfter.stdout + scAfter.stderr);
});

test('update stops and shows a hand-edited managed block without overwriting it, and rolls back pin on sync failure', t => {
  const { dir, app, cli } = makeProject(t);
  const distDir = join(dir, 'dist');
  packMutatedTarball({ outDir: distDir, versionOverride: '9.1.0' });
  packMutatedTarball({ outDir: distDir, versionOverride: '9.2.0' });
  packMutatedTarball({
    outDir: distDir,
    versionOverride: '9.3.0',
    mutate(pkgRoot) {
      const gluePath = join(pkgRoot, 'src/glue.mjs');
      const src = readFileSync(gluePath, 'utf8');
      writeFileSync(gluePath, src.replace('export function runSyncCli(', 'export function runSyncCli_orig(')
        + '\nexport function runSyncCli() { throw Error("simulated sync failure in 9.3.0"); }\n');
    },
  });

  assert.equal(cli(['init', '--agents', 'claude', '--typecheck', 'npm run typecheck']).status, 0);
  assert.equal(cli(['update', '--to', '9.1.0', '--from', distDir]).status, 0);

  // 1. Hand-edit managed block in CLAUDE.md -> update must refuse, show it, and not overwrite
  const origClaude = readFileSync(join(app, 'CLAUDE.md'), 'utf8');
  const editedClaude = origClaude.replace('cairvio status', 'MY HAND EDIT');
  writeFileSync(join(app, 'CLAUDE.md'), editedClaude);
  const blocked = cli(['update', '--to', '9.2.0', '--from', distDir]);
  assert.notEqual(blocked.status, 0, blocked.stdout + blocked.stderr);
  assert.match(blocked.stderr + blocked.stdout, /MY HAND EDIT/);
  assert.equal(readFileSync(join(app, 'CLAUDE.md'), 'utf8'), editedClaude);
  assert.equal(JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8')).version, '9.1.0');

  // 2. Restore CLAUDE.md, then update to broken 9.3.0 -> sync fails and pin rolls back to 9.1.0
  writeFileSync(join(app, 'CLAUDE.md'), origClaude);
  const failed = cli(['update', '--to', '9.3.0', '--from', distDir]);
  assert.notEqual(failed.status, 0, failed.stdout + failed.stderr);
  assert.match(failed.stderr + failed.stdout, /9\.1\.0/);
  assert.equal(JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8')).version, '9.1.0');
});
