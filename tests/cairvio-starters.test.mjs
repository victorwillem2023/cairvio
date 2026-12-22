import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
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
