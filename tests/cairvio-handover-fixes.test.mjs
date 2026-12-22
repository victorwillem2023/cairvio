import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { editVerdict, verdict } from '../payload/workflow/scripts/stop-points.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeProject(t, extraConfig = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-handover-')));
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
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: [],
    commands: { test: 'node --version', typecheck: 'node --version' },
    ...extraConfig,
  }, null, 2) + '\n');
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

test('Problem 1: removing sensitive.paths or naming fails gate and doctor even after commit until accepted via --ok-loosened', t => {
  const { dir, app, env, commit, cli } = makeProject(t, {
    security: { sensitive: { paths: ['src/index.ts'] } },
    naming: { files: [{ glob: 'src/**/*.ts', style: 'kebab' }] },
  });

  // First gate run records the guard settings in .cairvio/guard-settings.json
  const first = cli(['gate']);
  assert.equal(first.status, 0, first.stdout + first.stderr);
  commit('record guards');

  // Remove sensitive.paths and naming and commit the removal
  const cfg = JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8'));
  delete cfg.security;
  cfg.naming = null;
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(cfg, null, 2) + '\n');
  commit('drop guards');

  const failGate = cli(['gate']);
  assert.notEqual(failGate.status, 0, failGate.stdout + failGate.stderr);
  assert.match(failGate.stdout, /FAIL loosened/);
  assert.match(failGate.stdout, /sensitive\.paths: taken out/);
  assert.match(failGate.stdout, /naming: taken out/);

  const failDoctor = cli(['doctor']);
  assert.notEqual(failDoctor.status, 0, failDoctor.stdout + failDoctor.stderr);
  assert.match(failDoctor.stderr + failDoctor.stdout, /sensitive\.paths: taken out/);

  // Accept via --ok-loosened in simulated TTY -> both gate and doctor pass
  const preload = join(dir, 'tty.mjs');
  writeFileSync(preload, 'Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });\n');
  const okTty = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, bin, '--project', app, 'gate', '--ok-loosened'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, input: 'yes\n',
  });
  assert.equal(okTty.status, 0, okTty.stdout + okTty.stderr);

  assert.equal(cli(['gate']).status, 0);
  assert.equal(cli(['doctor']).status, 0);
});

test('Problem 2: corrupted or stripped Claude hooks fail gate and harness --check, and harness --sync repairs them', t => {
  const { app, cli } = makeProject(t, { agents: ['claude'] });
  assert.equal(cli(['harness', '--sync']).status, 0);
  assert.equal(cli(['gate']).status, 0);

  // Corrupted JSON in .claude/settings.json
  writeFileSync(join(app, '.claude/settings.json'), '{not valid json');
  const badJson = cli(['harness', '--check']);
  assert.notEqual(badJson.status, 0);
  assert.match(badJson.stderr, /stop points were overwritten/i);

  // Valid JSON with stripped hooks
  writeFileSync(join(app, '.claude/settings.json'), '{}\n');
  const stripped = cli(['gate']);
  assert.notEqual(stripped.status, 0);
  assert.match(stripped.stderr + stripped.stdout, /Missing or changed/i);

  // harness --sync repairs it
  assert.equal(cli(['harness', '--sync']).status, 0);
  assert.equal(cli(['gate']).status, 0);
});

test('Problem 3 & 4: standalone messages use cairvio commands, cairvio signoff is denied, and PERFORMANCE guide is clean', t => {
  const v = verdict('cairvio signoff', { commit: Date.now(), push: Date.now() }, Date.now(), { standalone: true });
  assert.equal(v.ok, false);
  assert.match(v.why, /cairvio signoff/);

  const ev = editVerdict('/repo/app', '/repo/app/docs/company/SIGNOFFS.md', { mainEdits: true, standalone: true });
  assert.match(ev ?? '', /cairvio signoff/);
  assert.doesNotMatch(ev ?? '', /npm run signoff/);

  const { cli } = makeProject(t);
  const perf = cli(['skill', 'guide', 'PERFORMANCE']);
  assert.equal(perf.status, 0, perf.stdout + perf.stderr);
  assert.doesNotMatch(perf.stdout, /workflow\/|npm run speed|npm run load|docs\/PRODUCTION\.md/);
  assert.match(perf.stdout, /cairvio\.json/);
  assert.match(perf.stdout, /\.cairvio\/speed-baseline\.json/);
  assert.match(perf.stdout, /cairvio speed/);
  assert.match(perf.stdout, /cairvio load/);
});
