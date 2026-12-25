// A check that fails says only what failed, with file and line, and the rest stays one command away. The outputs in tests/said/ are real
// ones, each of a run where something fails in a known place.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { failuresIn, onlyFailed } from '../payload/workflow/tools/lib/onlyfailed.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const said = (name) => readFileSync(join(import.meta.dirname, 'said', `${name}.txt`), 'utf8');
const places = (text) => failuresIn(text, '/work/shop').map((f) => f.where);

const KNOWN = {
  'node-spec': ['tests/bad.test.ts:5:52', 'tests/bad.test.ts:6:46', 'tests/help.ts:2:12'],
  quiet: ['tests/bad.test.ts:5', 'tests/bad.test.ts:6', 'tests/help.ts:2:12'],
  stop: ['stop/a.test.ts:1:1', 'tests/help.ts:2', 'stop/c.test.ts:2', 'stop/d.test.ts:1:1'],
  vitest: ['j/a.test.cjs:1:1', 't/a.test.ts:3:68', 'src/h.ts:4:12'],
  jest: ['j/a.test.cjs:2:17'],
  eslint: ['src/e.js:1:11'],
  biome: ['src/h.ts:3:9', 'src/h.ts:3:15', 'src/h.ts'],
  tscp: ['src/bad.ts:1:7'],
  py: ['test_a.py:5', 'test_a.py:2', 'm.py:1:1', 'm.py:1:8', 'm.py:3'],
  go: ['a_test.go:3', 'a_test.go:4'],
  rs: ['src/lib.rs:2:13'],
  rsc: ['src/lib.rs:1:21'],
};
for (const [tool, where] of Object.entries(KNOWN)) test(`every failure is found with its file and line: ${tool}`, () => assert.deepEqual(places(said(tool)), where));

test('the same on Windows, with its own paths and line ends', () => {
  const win = said('node-spec').replaceAll('file:///work/shop/', 'file:///C:/Users/v/shop/').replace(/\n/g, '\r\n');
  assert.deepEqual(failuresIn(win, 'C:\\Users\\v\\shop').map((f) => f.where), KNOWN['node-spec']);
  assert.deepEqual(failuresIn('src\\web\\a.ts(3,4): error TS2322: Wrong.\r\n', 'C:\\Users\\v\\shop').map((f) => f.where), ['src/web/a.ts:3:4']);
});

test('the reason stays, and what the file printed before it stopped', () => {
  const { text, short } = onlyFailed(said('stop'), { root: '/work/shop' });
  assert.ok(short);
  for (const why of [/Cannot find module/, /Cannot read properties of null/, /Expected ','/, /the database is not there/]) assert.match(text, why);
  assert.doesNotMatch(text, /node:internal/);
});

test('the first of many failures does not fall off', () => {
  const many = Array.from({ length: 200 }, (_, i) => `src/a.ts(${i + 1},1): error TS2322: Wrong ${i + 1}.`).join('\n');
  const { text } = onlyFailed(many, { most: 60 });
  assert.match(text, /^src\/a\.ts:1:1 - TS2322: Wrong 1\.$/m);
  assert.match(text, /and 188 more:/);
  assert.match(text, /\.\.\. and 128 more/);
});

test('failures the tool counts and nobody could read are said, and an unknown output keeps its last lines', () => {
  assert.match(onlyFailed(`${said('jest').replace('1 failed, 1 passed, 2 total\nSnap', '4 failed, 1 passed, 5 total\nSnap')}`, { root: '/work/shop' }).text, /3 more failed than could be read here/);
  const odd = Array.from({ length: 90 }, (_, i) => `line ${i}`).join('\n');
  assert.deepEqual(onlyFailed(odd, { most: 60 }), { text: odd.split('\n').slice(-60).join('\n'), short: true });
  assert.deepEqual(onlyFailed('it is broken', {}), { text: 'it is broken', short: false });
});

test('what went wrong after the last failure is still there', () => {
  assert.match(onlyFailed(`${said('vitest')}\nThe pictures could not be made: no disk space\n`, { root: '/work/shop' }).text, /no disk space/);
});

test('the gate prints what failed, and "gate --said" all of it', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'cairvio-said-')), dir = join(root, 'shop');
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, CAIRVIO_HOME: join(root, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI; delete env.NODE_TEST_CONTEXT;
  mkdirSync(dir);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env });
  writeFileSync(join(dir, 'said.txt'), said('vitest'));
  writeFileSync(join(dir, 'fail.cjs'), "process.stdout.write(require('fs').readFileSync('said.txt', 'utf8')); process.exitCode = 1;\n");
  writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node fail.cjs', typecheck: 'node -e 0' } }));
  const kit = (...a) => { const r = spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), ...a], { cwd: dir, env, encoding: 'utf8', windowsHide: true }); return r.stdout + r.stderr; };
  assert.match(kit('gate', '--said'), /Nothing is kept/);
  const out = kit('gate', '--all');
  assert.match(out, /^FAIL tests/m);
  assert.match(out, /src\/h\.ts:4:12 - shop > throws/);
  assert.doesNotMatch(out, /Failed Suites/);
  assert.match(out, /cairvio gate --said tests/);
  assert.match(kit('gate', '--said', 'tests'), /Failed Suites 1/);
  assert.match(kit('gate', '--said'), /^tests, /);
});
