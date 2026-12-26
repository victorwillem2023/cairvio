import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeTemp(t, prefix = 'cairvio-step8-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return dir;
}

function cleanEnv(home, gitCfg) {
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: gitCfg };
  for (const k of Object.keys(env)) {
    if ((k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') || ['CI', 'NODE_TEST_CONTEXT'].includes(k)) delete env[k];
  }
  return env;
}

/** The checks that need packages from npm have nothing to run here, where nothing is installed. */
function withoutPackages(app) {
  const file = join(app, 'package.json'), pkg = JSON.parse(readFileSync(file, 'utf8'));
  delete pkg.devDependencies;
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
  for (const f of ['biome.json', 'knip.json']) rmSync(join(app, f));
}

test('cairvio init meets the 10-path footprint budget, preserves existing scripts, detects 5.x, and repeated sync is byte-identical', t => {
  const tmp = makeTemp(t);
  const home = join(tmp, 'home');
  const env = cleanEnv(home, join(tmp, 'empty.gitconfig'));
  const repo = join(tmp, 'existing');
  mkdirSync(repo);
  const git = (...args) => execFileSync('git', args, { cwd: repo, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');

  const pkgBefore = JSON.stringify({
    name: 'existing-app', private: true, type: 'module',
    scripts: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"', custom: 'echo hi' },
  }, null, 2) + '\n';
  writeFileSync(join(repo, 'package.json'), pkgBefore);
  writeFileSync(join(repo, '.gitignore'), 'dist/\n');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'initial');

  const cli = (...args) => spawnSync(process.execPath, [bin, '--project', repo, ...args], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });

  // Basic init stays well within the 10-path footprint budget and copies zero tools/tests/guides
  const initRes = cli('init', '--json');
  assert.equal(initRes.status, 0, initRes.stderr + initRes.stdout);
  const info = JSON.parse(initRes.stdout);
  assert.ok(info.total <= 10, `expected <= 10 paths, got ${info.total}`);
  assert.deepEqual(info.corePaths.sort(), ['.cairvio/glue.json', '.gitignore', 'cairvio.json']);
  assert.equal(existsSync(join(repo, 'workflow')), false);
  assert.equal(readFileSync(join(repo, 'package.json'), 'utf8'), pkgBefore, 'package.json must stay untouched');
  assert.match(readFileSync(join(repo, '.gitignore'), 'utf8'), /^dist\//m);

  // Repeated sync is a byte-identical no-op
  const glueBefore = readFileSync(join(repo, '.cairvio/glue.json'), 'utf8');
  const secondSync = cli('sync', '--json');
  assert.equal(secondSync.status, 0, secondSync.stderr);
  assert.equal(JSON.parse(secondSync.stdout).changed, 0);
  assert.equal(readFileSync(join(repo, '.cairvio/glue.json'), 'utf8'), glueBefore);

  // User edits outside managed .gitignore block still pass sync --check
  writeFileSync(join(repo, '.gitignore'), readFileSync(join(repo, '.gitignore'), 'utf8') + '\n*.local\n');
  assert.equal(cli('sync', '--check').status, 0);

  // Never suggest a removed migration command.
  const legacy = join(tmp, 'legacy');
  mkdirSync(join(legacy, 'workflow'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: legacy, env });
  writeFileSync(join(legacy, 'workflow/record'), 'version=5.6.0\n');
  const initLegacy = spawnSync(process.execPath, [bin, '--project', legacy, 'init'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(initLegacy.status, 1);
  assert.match(initLegacy.stderr, /Automatic migration is unavailable/);
});

test('cairvio new scaffolds TS and Python projects; fresh clone without machine settings passes; hook tamper fails gate & sync --check', t => {
  const tmp = makeTemp(t);
  const home = join(tmp, 'home');
  const env = cleanEnv(home, join(tmp, 'empty.gitconfig'));

  // 1) Scaffold TS project outside Git with Claude + CI
  const created = spawnSync(process.execPath, [bin, 'new', 'fresh-ts', '--agents', 'claude', '--ci', '--typecheck', 'node -e "process.exit(0)"'], {
    cwd: tmp, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(created.status, 0, created.stderr + created.stdout);
  const app = join(tmp, 'fresh-ts');
  assert.equal(existsSync(join(app, 'cairvio.json')), true);
  assert.equal(existsSync(join(app, '.claude/settings.json')), true);
  assert.equal(existsSync(join(app, '.github/workflows/cairvio-gate.yml')), true);

  // App's own tests run with zero Cairvio cache / settings
  const appTest = spawnSync(process.execPath, ['--import', './tests/block-network.mjs', '--test', 'tests/index.test.ts'], {
    cwd: app, env: cleanEnv(join(tmp, 'no-such-home'), join(tmp, 'empty.gitconfig')), encoding: 'utf8', windowsHide: true,
  });
  assert.equal(appTest.status, 0, appTest.stderr + appTest.stdout);

  withoutPackages(app);
  // Commit and clone into a fresh checkout with empty CAIRVIO_HOME (no machine settings)
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  git(app, 'add', '-A');
  git(app, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');
  const cloneDir = join(tmp, 'fresh-clone');
  git(tmp, 'clone', '-q', app, cloneDir);

  const freshEnv = cleanEnv(join(tmp, 'fresh-home'), join(tmp, 'empty.gitconfig'));
  const cloneCli = (...args) => spawnSync(process.execPath, [bin, '--project', cloneDir, ...args], {
    cwd: tmp, env: freshEnv, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(cloneCli('sync', '--check').status, 0);
  assert.equal(cloneCli('doctor').status, 0);
  assert.equal(cloneCli('gate', '--all').status, 0);

  // Tampering with a managed hook fails sync --check, doctor, and gate!
  const claudeFile = join(cloneDir, '.claude/settings.json');
  const parsed = JSON.parse(readFileSync(claudeFile, 'utf8'));
  parsed.hooks.PreToolUse = [];
  writeFileSync(claudeFile, JSON.stringify(parsed, null, 2) + '\n');
  assert.equal(cloneCli('sync', '--check').status, 1);
  assert.equal(cloneCli('doctor').status, 1);
  assert.equal(cloneCli('gate', '--all').status, 1);

  // 2) Scaffold Python project with zero package.json
  const pyCreated = spawnSync(process.execPath, [bin, 'new', 'fresh-py', '--lang', 'python'], {
    cwd: tmp, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(pyCreated.status, 0, pyCreated.stderr + pyCreated.stdout);
  assert.equal(existsSync(join(tmp, 'fresh-py/pyproject.toml')), true);
  assert.equal(existsSync(join(tmp, 'fresh-py/package.json')), false);
});

test('cairvio eject removes only unchanged managed material, retains edits, and keeps project data and shared versions', t => {
  const tmp = makeTemp(t);
  const home = join(tmp, 'home');
  const env = cleanEnv(home, join(tmp, 'empty.gitconfig'));
  const repo = join(tmp, 'ejectable');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo, env });
  writeFileSync(join(repo, '.gitignore'), 'dist/\n');
  mkdirSync(join(repo, '.claude'), { recursive: true });
  writeFileSync(join(repo, '.claude/settings.json'), JSON.stringify({ permissions: { allow: ['Read'] } }, null, 2) + '\n');

  const cli = (...args) => spawnSync(process.execPath, [bin, '--project', repo, ...args], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(cli('init', '--agents', 'claude', '--ci').status, 0);

  // Create owner data (.cairvio/levels.json) and a shared machine version under CAIRVIO_HOME/versions
  writeFileSync(join(repo, '.cairvio/levels.json'), JSON.stringify({ phase: 'pilot' }, null, 2) + '\n');
  mkdirSync(join(home, 'versions/6.0.0'), { recursive: true });
  writeFileSync(join(home, 'versions/6.0.0/VERSION'), '6.0.0\n');

  // User edits the CI workflow — eject must retain and report it
  const ciPath = join(repo, '.github/workflows/cairvio-gate.yml');
  writeFileSync(ciPath, readFileSync(ciPath, 'utf8') + '# user custom step\n');

  const ejected = cli('eject', '--json');
  assert.equal(ejected.status, 0, ejected.stderr + ejected.stdout);
  const report = JSON.parse(ejected.stdout);
  assert.ok(report.retained.some(r => r.includes('cairvio-gate.yml')));
  assert.equal(existsSync(ciPath), true, 'user-edited CI file must be retained');
  assert.equal(existsSync(join(repo, 'cairvio.json')), false);
  assert.equal(existsSync(join(repo, '.cairvio/glue.json')), false);
  assert.equal(readFileSync(join(repo, '.gitignore'), 'utf8').trim(), 'dist/');
  assert.deepEqual(JSON.parse(readFileSync(join(repo, '.claude/settings.json'), 'utf8')), { permissions: { allow: ['Read'] } });
  // Project owner data and shared machine versions stay intact
  assert.equal(existsSync(join(repo, '.cairvio/levels.json')), true);
  assert.equal(existsSync(join(home, 'versions/6.0.0/VERSION')), true);
});
