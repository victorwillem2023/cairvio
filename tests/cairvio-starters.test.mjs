import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function cleanEnv(dir) {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  delete env.NODE_TEST_CONTEXT;
  return env;
}

test('TypeScript starter: cairvio new, printed install command, and gate --all pass', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-starter-ts-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = cleanEnv(dir);
  const dest = join(dir, 'ts-app');

  const created = spawnSync(process.execPath, [bin, 'new', dest, '--lang', 'typescript'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(created.status, 0, created.stdout + created.stderr);
  assert.match(created.stdout, /npm install/);

  const pkg = JSON.parse(readFileSync(join(dest, 'package.json'), 'utf8'));
  assert.ok(pkg.devDependencies?.typescript, 'TypeScript starter must include typescript');
  assert.ok(pkg.devDependencies?.['@types/node'], 'TypeScript starter must include @types/node');

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const inst = spawnSync(npmCmd, ['install', '--no-audit', '--no-fund'], {
    cwd: dest, env, encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32',
  });
  assert.equal(inst.status, 0, inst.stdout + inst.stderr);

  execFileSync('git', ['add', '-A'], { cwd: dest, env, windowsHide: true });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init'], { cwd: dest, env, windowsHide: true });

  const gate = spawnSync(process.execPath, [bin, '--project', dest, 'gate', '--all'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(gate.status, 0, gate.stdout + gate.stderr);
});

test('Python starter: cairvio new, printed install command, and gate --all pass', t => {
  const hasUv = spawnSync('uv', ['--version'], { encoding: 'utf8', windowsHide: true }).status === 0;
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-starter-py-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = cleanEnv(dir);
  const dest = join(dir, 'py-app');

  const created = spawnSync(process.execPath, [bin, 'new', dest, '--lang', 'python'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(created.status, 0, created.stdout + created.stderr);
  assert.match(created.stdout, /uv sync/);

  const pyproject = readFileSync(join(dest, 'pyproject.toml'), 'utf8');
  for (const dep of ['pytest', 'mypy', 'ruff']) {
    assert.match(pyproject, new RegExp(dep), `Python starter pyproject.toml must include ${dep}`);
  }
  assert.match(pyproject, /pythonpath/);

  if (!hasUv) {
    t.skip('uv not installed on PATH');
    return;
  }

  const sync = spawnSync('uv', ['sync'], { cwd: dest, env, encoding: 'utf8', windowsHide: true });
  assert.equal(sync.status, 0, sync.stdout + sync.stderr);

  execFileSync('git', ['add', '-A'], { cwd: dest, env, windowsHide: true });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init'], { cwd: dest, env, windowsHide: true });

  const gate = spawnSync(process.execPath, [bin, '--project', dest, 'gate', '--all'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(gate.status, 0, gate.stdout + gate.stderr);
});

test('Godot starter: a game in its own folder, with a preview and no web app, and gate --all passes', async t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-starter-godot-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = cleanEnv(dir), dest = join(dir, 'moon-tower');
  const run = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: dir, env, encoding: 'utf8', windowsHide: true });

  const created = run('new', dest, '--lang', 'godot');
  assert.equal(created.status, 0, created.stdout + created.stderr);
  for (const f of ['game/project.godot', 'game/main.tscn', 'game/main.gd', 'tools/preview.mjs']) assert.ok(existsSync(join(dest, f)), f);
  for (const f of ['src', 'tsconfig.json']) assert.equal(existsSync(join(dest, f)), false, f);
  assert.match(readFileSync(join(dest, 'game/project.godot'), 'utf8'), /name="moon-tower"/);

  execFileSync('git', ['add', '-A'], { cwd: dest, env, windowsHide: true });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init'], { cwd: dest, env, windowsHide: true });
  const gate = run('--project', dest, 'gate', '--all');
  assert.equal(gate.status, 0, gate.stdout + gate.stderr);

  // what a session and the preview write themselves leaves the work as it was
  writeFileSync(join(dest, '.env'), 'PORT=0\n');
  if (process.platform !== 'win32') {
    const godot = join(dir, 'godot');
    writeFileSync(`${godot}.mjs`, "import { writeFileSync } from 'node:fs'; writeFileSync(process.argv.at(-1), '<p>game</p>');");
    writeFileSync(godot, `#!/bin/sh\nexec "${process.execPath}" "${godot}.mjs" "$@"\n`, { mode: 0o755 });
    const preview = spawn(process.execPath, ['tools/preview.mjs', 'game'], { cwd: dest, env: { ...env, GODOT: godot, PORT: '0' } });
    t.after(() => preview.kill());
    const url = await new Promise(done => preview.stdout.on('data', d => { const at = /http:\S+/.exec(d); if (at) done(at[0]); }));
    assert.match(await (await fetch(url)).text(), /<p>game/);
  }
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: dest, env, encoding: 'utf8', windowsHide: true }), '');

  // its one test notices a scene that names a file that went away
  rmSync(join(dest, 'game/main.gd'));
  const broken = spawnSync(process.execPath, ['--test', join(dest, 'tests/game.test.mjs')], { cwd: dest, env, encoding: 'utf8', windowsHide: true });
  assert.notEqual(broken.status, 0);
  assert.match(broken.stdout, /names main\.gd/);
});
