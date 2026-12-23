import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { packRelease } from '../scripts/pack-cairvio.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

test('generated CI workflow pins actions, fetches/verifies Cairvio from GitHub releases, covers npm & Python, and passes --base on push', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-ci-wf-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, env, windowsHide: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'ci-demo', private: true, type: 'module', scripts: { test: 'node --version', typecheck: 'node --version' } }, null, 2) + '\n');

  const init = spawnSync(process.execPath, [bin, '--project', app, 'init', '--ci'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
  assert.equal(init.status, 0, init.stdout + init.stderr);

  const wfPath = join(app, '.github/workflows/cairvio-gate.yml');
  assert.equal(existsSync(wfPath), true);
  const wf = readFileSync(wfPath, 'utf8');

  // Pinned actions (40-hex commit SHAs, no unpinned @v4)
  assert.doesNotMatch(wf, /uses:\s+actions\/[a-z-]+@v\d/);
  assert.match(wf, /uses:\s+actions\/checkout@[0-9a-f]{40}/);
  assert.match(wf, /uses:\s+actions\/setup-node@[0-9a-f]{40}/);
  assert.match(wf, /fetch-depth:\s*0/);
  assert.match(wf, /node-version:\s*26/);

  // Reads version from cairvio.json and downloads + verifies tarball from GitHub releases (no hardcoded version)
  assert.doesNotMatch(wf, new RegExp(version.replace(/\./g, '\\.')));
  assert.match(wf, /cairvio\.json/);
  assert.match(wf, /github\.com\/victorwillem2023\/cairvio\/releases\/download/);
  assert.match(wf, /sha256sum\s+-c/);

  // Covers npm and Python project package install
  assert.match(wf, /package-lock\.json/);
  assert.match(wf, /pyproject\.toml/);

  // Runs sync --check and gate --all with --base on push
  assert.match(wf, /cairvio sync --check/);
  assert.match(wf, /cairvio gate --all/);
  assert.match(wf, /--base/);
  assert.match(wf, /github\.event\.before/);
});

test('CI commands pass in a clean folder with packed tarball installed and no repo cairvio on PATH', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-ci-run-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const distDir = join(dir, 'dist');
  const packed = packRelease({ outDir: distDir });

  // Verify the checksum file matches the tarball (same verification CI performs)
  const expectedLine = readFileSync(`${packed.tarball}.sha256`, 'utf8').trim();
  const actualHash = createHash('sha256').update(readFileSync(packed.tarball)).digest('hex');
  assert.ok(expectedLine.startsWith(actualHash), 'checksum file must match tarball sha256');

  // Install the packed tarball into a clean prefix directory
  const prefix = join(dir, 'prefix');
  mkdirSync(prefix, { recursive: true });
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const inst = spawnSync(npmCmd, ['install', '--prefix', prefix, '--no-audit', '--no-fund', packed.tarball], {
    cwd: dir, encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32',
  });
  assert.equal(inst.status, 0, inst.stdout + inst.stderr);

  const binDir = join(prefix, 'node_modules', '.bin');
  const cairvioCmd = process.platform === 'win32' ? 'cairvio.cmd' : 'cairvio';
  assert.equal(existsSync(join(binDir, cairvioCmd)), true);

  // Create a clean project and run sync --check + gate --all --base <prev> using ONLY the installed cairvio
  const env = {
    ...process.env,
    PATH: binDir + delimiter + process.env.PATH,
    GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'),
    CAIRVIO_HOME: join(dir, 'home'),
  };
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
    name: 'clean-ci-app', private: true, type: 'module',
    scripts: { test: 'node --version', typecheck: 'node --version' },
  }, null, 2) + '\n');
  writeFileSync(join(app, 'src/index.ts'), 'export const v = 1;\n');
  writeFileSync(join(app, 'tests/index.test.ts'), 'export {};\n');

  const runCairvio = (args) => spawnSync(cairvioCmd, args, {
    cwd: app, env, encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32',
  });

  assert.equal(runCairvio(['init', '--ci', '--typecheck', process.platform === 'win32' ? '"npm run typecheck"' : 'npm run typecheck']).status, 0);
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');
  const prevSha = git('rev-parse', 'HEAD');

  writeFileSync(join(app, 'src/index.ts'), 'export const v = 2;\n');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'update v');

  const sc = runCairvio(['sync', '--check']);
  assert.equal(sc.status, 0, sc.stdout + sc.stderr);

  const g = runCairvio(['gate', '--all', '--base', prevSha]);
  assert.equal(g.status, 0, g.stdout + g.stderr);
});
