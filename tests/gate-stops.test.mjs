// What the gate remembers of its checks (which stopped a change, how long each took), and the app that isn't opened when nothing
// that it is made of changed.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';
import { perCheck, readRuns, recordRun, stopLines } from '../payload/workflow/tools/lib/gatelog.mjs';

const run = (branch, stopped, took = { size: 1 }, advised = []) => ({ at: '2026-12-23T10:00:00.000Z', branch, ship: false, took, stopped, advised });

test('a check that stops the same work again and again counts once, until it lets that work through', () => {
  const rows = perCheck([run('a', 'size'), run('a', 'size'), run('b', 'size'), run('a', null), run('a', 'size'), run('b', null, { size: 1, tests: 5 }, ['size'])]);
  assert.deepEqual(rows.map((r) => [r.name, r.stops, r.advice, r.runs, r.seconds]), [['size', 3, 1, 6, 6], ['tests', 0, 0, 1, 5]]);
});

test('the record keeps the newest runs, and a broken line costs only that line', t => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-runs-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'runs.jsonl');
  assert.match(stopLines(readRuns(file))[0], /No gate run is recorded yet/);
  const line = `${JSON.stringify(run('old', 'size'))}\n`;
  writeFileSync(file, `${line}half a li\n${JSON.stringify({ ...run('odd', null), advised: 'size' })}\n`);
  recordRun(file, run('new', null));
  assert.deepEqual(readRuns(file).map((r) => r.branch), ['old', 'new']);
  writeFileSync(file, line.repeat(3999));
  recordRun(file, run('new', null));
  const runs = readRuns(file);
  assert.equal(runs.length, 2000);
  assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 2000);
  assert.equal(runs.at(-1).branch, 'new');
});

test('a finish opens the app for a change of the app, not for one of texts or tests; and the gate says what it stopped', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'gate-stops-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || k === 'CI') delete env[k];
  const app = join(dir, 'app');
  for (const d of ['src', 'tests', 'docs', '.cairvio']) mkdirSync(join(app, d), { recursive: true });
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: app, env, encoding: 'utf8', windowsHide: true });
  const put = (f, text) => writeFileSync(join(app, f), text);
  const gate = (...a) => { const r = spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), '--project', app, 'gate', ...a], { cwd: dir, env, encoding: 'utf8', windowsHide: true }); return { status: r.status, out: r.stdout + r.stderr }; };
  git('init', '-q', '-b', 'main');
  put('cairvio.json', JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node --version', typecheck: 'node --version' },
    checks: [{ name: 'opens', command: 'node opens.mjs', when: ['src/web/**'], ship: true }] }));
  put('.cairvio/levels.json', JSON.stringify({ phase: 'prototype', checks: { size: 'fail' }, process: {} }));
  put('opens.mjs', 'console.log("opened");\n');
  put('src/index.ts', 'export const ok = 1;\n');
  put('src/old.ts', 'export const old = 1;\n');
  put('tests/index.test.ts', "import '../src/index.ts';\nimport '../src/old.ts';\n");
  put('docs/ABOUT.md', '# About\n');
  git('add', '-A'); git('commit', '-qm', 'start');
  const opens = () => { const { out } = gate('--ship', '--fresh'); return /^ok\s+opens .*$/m.exec(out)?.[0] ?? assert.fail(out); };

  // a change that only takes a file away is checked and tested like any other
  rmSync(join(app, 'src/old.ts'));
  const away = gate('--fresh').out;
  assert.match(away, /1 removed/);
  assert.doesNotMatch(away, /nothing changed|only docs/);
  assert.match(away, /^(?:ok|FAIL)\s+tests\b(?!.*(?:no test|nothing)).*$/m, away);
  git('checkout', '-q', '.');
  put('docs/ABOUT.md', '# About us\n');
  put('tests/index.test.ts', "import '../src/index.ts';\nimport '../src/old.ts';\nexport const more = 1;\n");
  assert.match(opens(), /only docs, notes or tests changed/);
  rmSync(join(app, 'src/old.ts'));
  put('tests/index.test.ts', "import '../src/index.ts';\n");
  assert.doesNotMatch(opens(), /changed/, 'a file taken out is a change of the app');
  git('checkout', '-q', '.');
  put('src/index.ts', "export { more } from '../tests/index.test.ts';\n");
  git('commit', '-qam', 'the app loads a test file'); git('checkout', '-qb', 'work');
  put('tests/index.test.ts', 'export const more = 2;\n');
  assert.doesNotMatch(opens(), /changed/, 'a test file the app loads is part of the app');
  git('checkout', '-q', '.'); git('checkout', '-q', 'main'); git('reset', '-q', '--hard', 'HEAD~1');
  put('docs/ABOUT.md', '# About us\n');
  assert.doesNotMatch((() => { const { out } = gate('--ship', '--all', '--fresh'); return /^ok\s+opens .*$/m.exec(out)?.[0] ?? assert.fail(out); })(), /changed/, 'the whole gate opens it always');
  put('src/index.ts', 'export const ok = 2;\n');
  assert.doesNotMatch(opens(), /changed/);

  git('add', '-A'); git('commit', '-qm', 'on main');
  assert.doesNotMatch(opens(), /changed/, 'committed on main: nothing to compare with');

  put('src/big.ts', Array.from({ length: 600 }, (_, i) => `export const v${i} = ${i};\n`).join(''));
  assert.match(gate().out, /FAIL size/);
  assert.match(gate().out, /FAIL size/);
  const said = gate('--stops');
  assert.equal(said.status, 0, said.out);
  assert.match(said.out, /9 gate runs since/);
  assert.match(said.out, /size\s+stopped 1, /);
  assert.ok(existsSync(join(app, '.git/cairvio-gate-runs.jsonl')));
  assert.doesNotMatch(readFileSync(join(app, '.git/cairvio-gate-runs.jsonl'), 'utf8'), /big\.ts/, 'names and times only');
});
