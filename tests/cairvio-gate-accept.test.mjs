import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';
import { verdict } from '../payload/workflow/scripts/stop-points.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeProject(t, extraConfig = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-gate-accept-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const cfg = {
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: [],
    commands: { test: 'node --version', typecheck: 'node --version' },
    ...extraConfig,
  };
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(cfg, null, 2) + '\n');
  writeFileSync(join(app, 'src/index.ts'), 'export const ok = 1;\n');
  writeFileSync(join(app, 'tests/index.test.ts'), 'export {};\n');
  const commit = (msg = 'commit') => {
    git('add', '-A');
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', msg);
  };
  commit('init');
  const cli = (args, opts = {}) => spawnSync(process.execPath, [bin, '--project', app, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, ...opts,
  });
  return { dir, app, env, git, commit, cli };
}

test('gate --update-baseline accepts a 600-line file and then gate passes', t => {
  const { app, commit, cli } = makeProject(t);
  const bigLines = Array.from({ length: 600 }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n';
  writeFileSync(join(app, 'src/big.ts'), bigLines);
  commit('add big file');

  const first = cli(['gate']);
  assert.notEqual(first.status, 0, first.stdout + first.stderr);
  assert.match(first.stdout, /FAIL size/);

  const unrec = cli(['gate', '--unrecorded']);
  assert.equal(unrec.status, 0, unrec.stdout + unrec.stderr);

  const missingGrowth = cli(['gate', '--update-baseline', '--allow-growth']);
  assert.notEqual(missingGrowth.status, 0);
  assert.match(missingGrowth.stderr, /--allow-growth/);

  const missingTake = cli(['gate', '--update-baseline', '--take']);
  assert.notEqual(missingTake.status, 0);
  assert.match(missingTake.stderr, /--take/);

  const upd = cli(['gate', '--update-baseline']);
  assert.equal(upd.status, 0, upd.stdout + upd.stderr);
  assert.equal(existsSync(join(app, '.cairvio/baseline.json')), true);
  commit('take baseline');

  const after = cli(['gate']);
  assert.equal(after.status, 0, after.stdout + after.stderr);
  assert.match(after.stdout, /ok\s+size/);
});

test('removed boundary rule fails gate, is refused without a terminal, and passes once accepted in a terminal', t => {
  const { dir, app, env, cli } = makeProject(t, {
    boundaries: [{ from: 'src/a/**', forbid: ['src/b/**'], why: 'keep a apart from b' }],
  });

  // Remove the boundary rule
  const cfg = JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8'));
  cfg.boundaries = [];
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(cfg, null, 2) + '\n');

  const fail = cli(['gate']);
  assert.notEqual(fail.status, 0, fail.stdout + fail.stderr);
  assert.match(fail.stdout, /FAIL loosened/);
  assert.match(fail.stdout, /cairvio gate --ok-loosened/);

  // Without a terminal (piped stdin), --ok-loosened must be refused
  const noTty = cli(['gate', '--ok-loosened'], { input: 'yes\n' });
  assert.notEqual(noTty.status, 0, noTty.stdout + noTty.stderr);
  assert.match(noTty.stdout, /own terminal/);

  // With a terminal (simulated TTY via preload), --ok-loosened accepts the loosening
  const preload = join(dir, 'tty.mjs');
  writeFileSync(preload, 'Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });\n');
  const okTty = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, bin, '--project', app, 'gate', '--ok-loosened'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, input: 'yes\n',
  });
  assert.equal(okTty.status, 0, okTty.stdout + okTty.stderr);
  assert.equal(existsSync(join(app, '.cairvio/loosened-ok.json')), true);

  const after = cli(['gate']);
  assert.equal(after.status, 0, after.stdout + after.stderr);
  assert.match(after.stdout, /ok\s+loosened/);
});

test('stop-points hook refuses cairvio gate --ok-loosened and help lists accept options', t => {
  const v1 = verdict('cairvio gate --ok-loosened', {});
  assert.equal(v1.ok, false);
  assert.match(v1.why, /--ok-loosened/);

  const v2 = verdict('node bin/cairvio.mjs --project /tmp/x gate --ok-loosened', {});
  assert.equal(v2.ok, false);
  assert.match(v2.why, /--ok-loosened/);

  const help = spawnSync(process.execPath, [bin, 'help'], { encoding: 'utf8', windowsHide: true });
  assert.equal(help.status, 0);
  for (const opt of ['--update-baseline', '--ok-loosened', '--unrecorded', '--stops', '--allow-growth', '--take']) {
    assert.match(help.stdout, new RegExp(opt));
  }
});
