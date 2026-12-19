import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { packRelease, stageRelease } from '../scripts/pack-cairvio.mjs';
import { runtimeRoot } from '../src/project.mjs';
import { isExactVersion, isInstalledVersion, resolveRuntime } from '../src/versions.mjs';
import { setupWelcome } from '../src/welcome.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeTemp(t, prefix = 'cairvio-step4-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return dir;
}

function cleanEnv(home, extra = {}) {
  const env = { ...process.env, CAIRVIO_HOME: home, ...extra };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  delete env.NODE_TEST_CONTEXT;
  return env;
}

test('npm pack --dry-run includes runtime allowlist and excludes tests, fixtures and legacy installers', () => {
  const res = packRelease({ dryRun: true });
  assert.match(res.output, /bin\/cairvio\.mjs/);
  assert.match(res.output, /src\/versions\.mjs/);
  assert.match(res.output, /templates\/block-network\.mjs/);
  assert.doesNotMatch(res.output, /npm notice \S+\s+tests\//);
  assert.doesNotMatch(res.output, /\binstall\.mjs\b/);
  assert.doesNotMatch(res.output, /\bmigrations\//);
  assert.doesNotMatch(res.output, /\bfixtures\//);
});

test('isExactVersion and resolveRuntime reject ranges, paths, URLs and missing versions', t => {
  const home = makeTemp(t, 'cairvio-ver-');
  for (const bad of ['^6.0.0', '~6.0.0', '>=6.0.0', 'latest', '6.0', '../6.0.0', 'https://example.com/c.tgz', '6.0.0-alpha.1', '']) {
    assert.equal(isExactVersion(bad), false, `should reject ${bad}`);
    assert.throws(() => resolveRuntime({ pinnedVersion: bad, bundledVersion: '5.6.0', bundledRoot: runtimeRoot, home }), /exact release number/);
  }
  assert.throws(
    () => resolveRuntime({ pinnedVersion: '6.9.9', bundledVersion: '5.6.0', bundledRoot: runtimeRoot, home }),
    /cairvio setup --version 6\.9\.9/,
  );
});

test('setupWelcome fits the cairn and wordmark to the terminal and respects output modes', () => {
  const full = setupWelcome({ version: '6.0.0', tty: true, columns: 80 });
  const [logo] = full.split('\n\n');
  const readme = readFileSync(join(runtimeRoot, 'README.md'), 'utf8');
  assert.ok(readme.includes(logo), 'the quick start should show the same logo as setup');
  assert.match(full, /Scripts check\. The AI judges\. You decide\./);
  assert.match(full, /Cairvio v6\.0\.0/);
  assert.match(full, /✓ Installation complete/);
  assert.match(full, /Where to next\?/);
  assert.match(full, /cairvio init/);
  assert.match(full, /cairvio new/);
  assert.match(full, /cairvio help/);

  for (const columns of [44, 78, 79, 80]) {
    const colored = setupWelcome({ version: '6.0.0', tty: true, columns, color: true });
    const plain = stripVTControlCharacters(colored);
    assert.notEqual(colored, plain);
    assert.ok(plain.split('\n').every(line => line.length <= columns));
    if (columns >= 79) assert.equal(plain, full);
    else {
      assert.match(plain, /CAIRVIO/);
      assert.match(plain, /The AI judges\./);
    }
  }

  const filtered = setupWelcome({ version: '6.0.0', tty: true, columns: 80, available: ['help'] });
  assert.match(filtered, /cairvio help/);
  assert.doesNotMatch(filtered, /cairvio init/);

  const narrow = setupWelcome({ version: '6.0.0', tty: true, columns: 38 });
  assert.match(narrow, /^  Cairvio v6\.0\.0/);
  assert.match(narrow, /Where to next\?/);

  const ascii = setupWelcome({ version: '6.0.0', tty: true, columns: 80, ascii: true, color: true });
  assert.match(ascii, /\[ok\] Installation complete/);
  assert.ok(/^[ -~\n]+$/.test(ascii));

  for (const off of [{ ok: false }, { tty: false }, { ci: true }, { json: true }, { quiet: true }, { hook: true }, { update: true }]) {
    assert.equal(setupWelcome({ version: '6.0.0', tty: true, columns: 80, ...off }), '');
  }
});

test('offline tarballs, two pins, pass invalidation, damaged/interrupted/concurrent setup and session notice', async t => {
  const tmp = makeTemp(t, 'cairvio-pins-');
  const distDir = join(tmp, 'dist');
  const home = join(tmp, 'home');
  const gitCfg = join(tmp, 'empty.gitconfig');
  const env = cleanEnv(home, { GIT_CONFIG_GLOBAL: gitCfg });

  // Pack two offline releases: 6.0.0 (normal) and 6.0.1 (adds a failing check in gate)
  const p600 = packRelease({ outDir: distDir, versionOverride: '6.0.0' });
  assert.ok(existsSync(p600.tarball));

  // Build 6.0.1 by staging a copy whose gate.mjs adds a new failing check AFTER the cached-pass early return
  const stage601 = join(tmp, 'stage-601');
  stageRelease({ stageDir: stage601, versionOverride: '6.0.1' });
  const gate601 = join(stage601, 'payload/workflow/tools/gate.mjs');
  const gateSrc = readFileSync(gate601, 'utf8');
  assert.ok(gateSrc.includes('function listFiles()'), 'expected listFiles anchor in gate.mjs');
  writeFileSync(gate601, gateSrc.replace(
    'function listFiles() {',
    'console.error("FAIL new-601-check: policy added in 6.0.1"); process.exit(1);\nfunction listFiles() {',
  ));
  const win = process.platform === 'win32';
  const pack601 = win
    ? spawnSync('npm.cmd pack', { cwd: stage601, encoding: 'utf8', shell: true, windowsHide: true })
    : spawnSync('npm', ['pack'], { cwd: stage601, encoding: 'utf8', windowsHide: true });
  assert.equal(pack601.status, 0, pack601.stderr + pack601.stdout);
  copyFileSync(join(stage601, 'cairvio-6.0.1.tgz'), join(distDir, 'cairvio-6.0.1.tgz'));

  // 1) Damaged archive fails cleanly and leaves no installed directory
  const badTgz = join(tmp, 'bad.tgz');
  writeFileSync(badTgz, 'not a real gzip archive');
  const badSetup = spawnSync(process.execPath, [bin, 'setup', '--version', '6.0.9', '--from', badTgz, '--quiet'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.notEqual(badSetup.status, 0);
  assert.equal(isInstalledVersion(home, '6.0.9'), false);
  assert.equal(existsSync(join(home, 'versions/6.0.9')), false);

  // 2) Wrong sha256 or empty sidecar fails integrity check
  const badHash = spawnSync(process.execPath, [bin, 'setup', '--version', '6.0.0', '--from', p600.tarball, '--sha256', '0'.repeat(64), '--quiet'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.notEqual(badHash.status, 0);
  assert.match(badHash.stderr, /Integrity check failed/);
  const emptySidecarTgz = join(tmp, 'empty-sidecar.tgz');
  copyFileSync(p600.tarball, emptySidecarTgz);
  writeFileSync(emptySidecarTgz + '.sha256', '   \n');
  const badSidecar = spawnSync(process.execPath, [bin, 'setup', '--version', '6.0.0', '--from', emptySidecarTgz, '--quiet'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.notEqual(badSidecar.status, 0);
  assert.match(badSidecar.stderr, /invalid or empty sidecar/);

  // 3) Interrupted setup (leftover dir without .complete) is not treated as installed and is cleanly replaced
  mkdirSync(join(home, 'versions/6.0.0'), { recursive: true });
  writeFileSync(join(home, 'versions/6.0.0/VERSION'), '6.0.0\n');
  assert.equal(isInstalledVersion(home, '6.0.0'), false);

  // 4) Simultaneous setup of 6.0.0 serializes cleanly via lockfile
  const runAsync = (...args) => new Promise(resolve => {
    const child = spawn(process.execPath, [bin, ...args], { cwd: tmp, env, windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', status => resolve({ status, out, err }));
  });
  const [s1, s2] = await Promise.all([
    runAsync('setup', '--version', '6.0.0', '--from', distDir, '--json'),
    runAsync('setup', '--version', '6.0.0', '--from', distDir, '--json'),
  ]);
  assert.equal(s1.status, 0, s1.err);
  assert.equal(s2.status, 0, s2.err);
  assert.equal(isInstalledVersion(home, '6.0.0'), true);

  // Install 6.0.1 too
  const s601 = spawnSync(process.execPath, [bin, 'setup', '--version', '6.0.1', '--from', distDir, '--quiet'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(s601.status, 0, s601.stderr);
  assert.equal(isInstalledVersion(home, '6.0.1'), true);

  // 5) Create a disposable project pinned to 6.0.0, run gate twice (second reuses pass), then flip ONLY the pin to 6.0.1
  const repo = join(tmp, 'shop');
  mkdirSync(repo);
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'core.autocrlf', 'false');
  const doc600 = {
    schemaVersion: 1, version: '6.0.0', profile: 'solo', language: 'typescript', modules: [],
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  };
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify(doc600, null, 2));
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');

  const g1 = spawnSync(process.execPath, [bin, '--project', repo, 'gate'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(g1.status, 0, g1.stderr + g1.stdout);
  assert.match(g1.stdout, /gate passed/);

  const g2 = spawnSync(process.execPath, [bin, '--project', repo, 'gate'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(g2.status, 0, g2.stderr + g2.stdout);
  assert.match(g2.stdout, /not run again/);

  // Create a linked session worktree still on 6.0.0, then bump main to 6.0.1
  const wt = join(tmp, 'shop-feat');
  git(repo, 'worktree', 'add', '-b', 'feat', wt, 'HEAD');
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ ...doc600, version: '6.0.1' }, null, 2));

  // Main now pins 6.0.1 -> old 6.0.0 pass CANNOT suppress the new failing check!
  const g601 = spawnSync(process.execPath, [bin, '--project', repo, 'gate'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(g601.status, 1, 'new 6.0.1 failing check must fail despite prior 6.0.0 pass');
  assert.match(g601.stderr + g601.stdout, /FAIL new-601-check/);

  // Session worktree still pins 6.0.0 -> runs 6.0.0 and prints a newer-main-pin notice without switching
  const stSession = spawnSync(process.execPath, [bin, '--project', wt, 'status'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(stSession.status, 0, stSession.stderr);
  assert.match(stSession.stdout, /Cairvio 6\.0\.0/);
  assert.match(stSession.stderr, /Note: main pins Cairvio 6\.0\.1, this session pins 6\.0\.0\. Staying on 6\.0\.0\./);

  // Doctor stays usable even when the project's pinned version is not installed yet
  writeFileSync(join(wt, 'cairvio.json'), JSON.stringify({ ...doc600, version: '6.9.9' }, null, 2));
  const drMissing = spawnSync(process.execPath, [bin, '--project', wt, 'doctor'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(drMissing.status, 1);
  assert.match(drMissing.stdout, /Cairvio doctor \(6\.9\.9\)/);
  assert.match(drMissing.stdout, /MISSING.*cairvio setup --version 6\.9\.9/);
});
