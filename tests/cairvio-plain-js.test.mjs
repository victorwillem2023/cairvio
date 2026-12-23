// A small project in plain JavaScript, switched on with `cairvio init`: the gate runs at once, and says what it leaves out.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

const TEST = "import test from 'node:test';\nimport { next } from '../src/a.mjs';\ntest('next', () => { if (next(1) !== 2) throw Error('wrong'); });\n";
function makeProject(t, files) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-plain-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if ((k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') || ['CI', 'NODE_TEST_CONTEXT'].includes(k)) delete env[k];
  const app = join(dir, 'app');
  const put = (path, text) => { mkdirSync(dirname(join(app, path)), { recursive: true }); writeFileSync(join(app, path), text); };
  for (const [path, text] of Object.entries(files)) put(path, typeof text === 'string' ? text : JSON.stringify(text));
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  const commit = () => { git('add', '-A'); git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'x'); };
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  commit();
  const cli = (...args) => { const r = spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), '--project', app, ...args], { cwd: dir, env, encoding: 'utf8', windowsHide: true }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
  const settings = () => JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8'));
  return { app, put, git, commit, cli, settings };
}

test('a project without types runs its checks at once, with the type check off and its own tests found', t => {
  const { put, commit, cli, settings } = makeProject(t, { 'package.json': { type: 'module', scripts: { test: 'node --test' } }, 'src/a.mjs': 'export const next = (n) => n + 1;\n', 'test/a.test.mjs': TEST });
  const init = cli('init');
  assert.ok(init.ok, init.out);
  assert.match(init.out, /Type check: off/);
  assert.equal(settings().commands.typecheck, undefined);
  assert.ok(settings().roots.includes('test'));
  commit();

  put('src/a.mjs', 'export const next = (n) => 1 + n;\n');
  assert.equal(cli('gate', '--list').out.trim(), 'test/a.test.mjs');
  assert.doesNotMatch(cli('verify', '--plan', '--json').out, /No existing test reaches/);
  const gate = cli('gate');
  assert.ok(gate.ok, gate.out);
  assert.match(gate.out, /^off {2}typecheck \(/m);
  assert.doesNotMatch(gate.out, /^ok +typecheck/m);

  // the first file with types: a pass from before counts no more, and nothing is skipped in silence
  put('src/b.ts', 'export const b: number = 1;\n');
  const typed = cli('gate');
  assert.ok(!typed.ok);
  assert.match(typed.out, /src\/b\.ts.*commands\.typecheck/);
});

test('taking the type check out counts as loosening, also when the types went with it', t => {
  const { app, put, git, commit, cli, settings } = makeProject(t, { 'package.json': { scripts: { test: 'node --test', typecheck: 'node --version' } }, 'src/a.mjs': 'export const next = (n) => n + 1;\n', 'test/a.test.mjs': TEST });
  assert.ok(cli('init').ok);
  assert.equal(settings().commands.typecheck, 'npm run typecheck');
  commit();
  git('checkout', '-q', '-b', 'feat');
  const { commands: { typecheck: _gone, ...commands }, ...rest } = settings();
  put('cairvio.json', JSON.stringify({ ...rest, commands }));
  put('package.json', JSON.stringify({ scripts: { test: 'node --test' } }));
  const gate = cli('gate');
  assert.ok(!gate.ok, app);
  assert.match(gate.out, /FAIL loosened[\s\S]*commands\.typecheck: taken out/);
});

test('a project with TypeScript gets its command, or is told what is missing', t => {
  const typed = { 'src/a.ts': 'export const a: number = 1;\n', 'tsconfig.json': {} };
  const clear = makeProject(t, { ...typed, 'package.json': { scripts: { test: 'node --test' }, devDependencies: { typescript: '5' } } });
  assert.ok(clear.cli('init').ok);
  assert.match(clear.settings().commands.typecheck, /tsc --noEmit$/);
  assert.equal(clear.settings().tests, undefined);

  const open = makeProject(t, { ...typed, 'package.json': { scripts: { test: 'echo later' } } });
  const said = open.cli('init');
  assert.match(said.out, /Tests: none to run yet[\s\S]*Type check: there are types here \(tsconfig\.json\)/);
  const gate = open.cli('gate');
  assert.ok(!gate.ok);
  assert.match(gate.out, /has no tests that Cairvio can run yet[\s\S]*has types \(tsconfig\.json\)/);
});

test('tests outside the folders the gate reads: all of them run', t => {
  const { put, commit, cli, settings } = makeProject(t, { 'package.json': { type: 'module', scripts: { test: 'node --test' } }, 'src/a.mjs': 'export const next = (n) => n + 1;\n', 'a.test.mjs': TEST.replace('../', './') });
  assert.ok(cli('init').ok);
  assert.equal(settings().commands.testFiles, undefined);
  commit();
  put('src/a.mjs', 'export const next = (n) => n + 2;\n');
  const gate = cli('gate');
  assert.ok(!gate.ok, gate.out);
  assert.match(gate.out, /FAIL tests/);
});
