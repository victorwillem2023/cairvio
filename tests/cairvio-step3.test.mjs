import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';
import { checkDeclarationExports } from '../scripts/typecheck-runtime.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeTemp(t, prefix = 'cairvio-step3-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return dir;
}

test('no internal test files remain under payload/ or modules/*/payload/', () => {
  assert.equal(existsSync(join(runtimeRoot, 'payload/workflow/tests')), false);
  for (const mod of readdirSync(join(runtimeRoot, 'modules'))) {
    assert.equal(existsSync(join(runtimeRoot, 'modules', mod, 'payload/workflow/tests')), false, `module ${mod} still has payload/workflow/tests`);
  }
  const coreTests = readdirSync(join(runtimeRoot, 'tests/kit')).filter(f => f.endsWith('.test.ts'));
  assert.ok(coreTests.length >= 100, `expected >= 100 core tests, got ${coreTests.length}`);
});

test('a planted .d.mts declaration mismatch is caught by checkDeclarationExports', async t => {
  const tmp = makeTemp(t, 'cairvio-dts-');
  const lib = join(tmp, 'payload/workflow/tools/lib');
  mkdirSync(lib, { recursive: true });
  writeFileSync(join(lib, 'sample.mjs'), 'export function realFn() { return 1; }\n');
  writeFileSync(join(lib, 'sample.d.mts'), 'export declare function realFn(): number;\nexport declare function ghostFn(): void;\n');
  const res = await checkDeclarationExports(tmp);
  assert.equal(res.count, 1);
  assert.equal(res.problems.length, 1);
  assert.match(res.problems[0], /ghostFn/);
});

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

test('a deliberately broken internal test fails the kit test runner', t => {
  const tmp = makeTemp(t, 'cairvio-broken-');
  const broken = join(tmp, 'broken.test.ts');
  writeFileSync(broken, "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('deliberate failure', () => assert.equal(1, 2));\n");
  const r = spawnSync(process.execPath, ['--import', './scripts/kit-test-loader.mjs', '--test', broken], {
    cwd: runtimeRoot, env: cleanEnv(), encoding: 'utf8', windowsHide: true,
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /deliberate failure/);
});

test('standalone app runs its own tests with CAIRVIO_HOME removed and blocks external network via project helper', t => {
  const tmp = makeTemp(t, 'cairvio-standalone-app-');
  const app = join(tmp, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  copyFileSync(join(runtimeRoot, 'templates/block-network.mjs'), join(app, 'tests/block-network.mjs'));
  writeFileSync(join(app, 'src/math.ts'), 'export const add = (a: number, b: number) => a + b;\n');
  writeFileSync(join(app, 'tests/math.test.ts'), [
    "import assert from 'node:assert/strict';",
    "import test from 'node:test';",
    "import { add } from '../src/math.ts';",
    "test('adds without Cairvio', () => assert.equal(add(2, 3), 5));",
  ].join('\n'));
  const env = cleanEnv({ CAIRVIO_HOME: join(tmp, 'deleted-cache') });
  // Normal tests pass with no Cairvio cache and no workflow/ imports
  const ok = spawnSync(process.execPath, ['--import', './tests/block-network.mjs', '--test', 'tests/math.test.ts'], {
    cwd: app, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(ok.status, 0, ok.stderr + ok.stdout);

  // Blocked external network test fails safely
  writeFileSync(join(app, 'tests/net.test.ts'), [
    "import net from 'node:net';",
    "import test from 'node:test';",
    "test('external connect is blocked', async () => {",
    "  await new Promise((res, rej) => { const s = net.connect(80, 'example.com'); s.on('connect', () => { s.end(); res(null); }); s.on('error', rej); });",
    "});",
  ].join('\n'));
  const blocked = spawnSync(process.execPath, ['--import', './tests/block-network.mjs', '--test', 'tests/net.test.ts'], {
    cwd: app, env, encoding: 'utf8', windowsHide: true,
  });
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stdout + blocked.stderr, /A test reached the network/);
});

test('Python project passes Cairvio status, gate --list and gate --all with no package.json or node_modules', t => {
  const tmp = makeTemp(t, 'cairvio-python-');
  const app = join(tmp, 'pyapp');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(tmp, 'empty.gitconfig'), CAIRVIO_HOME: join(tmp, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'python',
    modules: [],
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  }, null, 2));
  writeFileSync(join(app, 'src/calc.py'), 'def add(a: int, b: int) -> int:\n    return a + b\n');
  writeFileSync(join(app, 'tests/test_calc.py'), 'def test_add():\n    assert 1 + 1 == 2\n');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');

  assert.equal(existsSync(join(app, 'package.json')), false);
  assert.equal(existsSync(join(app, 'node_modules')), false);

  const cli = (...args) => spawnSync(process.execPath, [bin, '--project', app, ...args], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  const st = cli('status');
  assert.equal(st.status, 0, st.stderr);
  assert.match(st.stdout, new RegExp(`Cairvio ${version} / solo / production`));
  writeFileSync(join(app, 'src/calc.py'), 'def add(a: int, b: int) -> int:\n    return a + b + 0\n');
  const list = cli('gate', '--list');
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /everything/);
  const gate = cli('gate', '--all');
  // Every Cairvio built-in inspection, typecheck and test check runs without package.json or node_modules
  // (host-only Python linters like deptry/ruff may be absent on machines without uv/deptry).
  for (const check of ['layers', 'size', 'functions', 'secrets', 'typecheck', 'tests']) {
    assert.match(gate.stdout, new RegExp(`ok\\s+${check}\\b`), gate.stdout + gate.stderr);
  }
  // Standalone gate rejects --kit flag
  const kitFlag = cli('gate', '--kit');
  assert.equal(kitFlag.status, 1);
  assert.match(kitFlag.stderr, /Unsupported gate option: --kit/);
});

test('5.x compatibility staging supports install, --check and --update with moved kit tests', t => {
  const tmp = makeTemp(t, 'cairvio-compat-');
  const app = join(tmp, 'legacy');
  mkdirSync(app, { recursive: true });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(tmp, 'empty.gitconfig') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const installer = join(runtimeRoot, 'install.mjs');
  const runInst = (...args) => spawnSync(process.execPath, [installer, app, ...args], { cwd: runtimeRoot, env, encoding: 'utf8', windowsHide: true });
  const inst = runInst('--project', 'Compat', '--repo', 'example/compat', '--prefix', 'compat', '--lean');
  assert.equal(inst.status, 0, inst.stderr + inst.stdout);
  assert.equal(existsSync(join(app, 'workflow/tests/gate.test.ts')), true);
  assert.doesNotMatch(readFileSync(join(app, 'workflow/tests/gate.test.ts'), 'utf8'), /from ['"].*payload\/workflow\//);
  const check = runInst('--check');
  assert.equal(check.status, 0, check.stderr + check.stdout);
  const upd = runInst('--update');
  assert.equal(upd.status, 0, upd.stderr + upd.stdout);
});
