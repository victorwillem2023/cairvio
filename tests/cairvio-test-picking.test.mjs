import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeProject(t, { withTestFiles = true, phase = 'production', reach } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-picking-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  delete env.NODE_TEST_CONTEXT;
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  mkdirSync(join(app, '.cairvio'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const commands = {
    test: 'node --test "tests/**/*.test.ts"',
    typecheck: 'node --version',
    ...(withTestFiles ? { testFiles: 'node --test' } : {}),
  };
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: [],
    commands,
  }, null, 2) + '\n');
  writeFileSync(join(app, '.cairvio/levels.json'), JSON.stringify({
    phase,
    ...(reach ? { reach } : {}),
  }, null, 2) + '\n');
  writeFileSync(join(app, 'src/a.ts'), 'export const a = 1;\n');
  writeFileSync(join(app, 'src/b.ts'), "import { a } from './a.ts';\nexport const b = a + 1;\n");
  writeFileSync(join(app, 'tests/a.test.ts'), [
    "import { appendFileSync } from 'node:fs';",
    "import test from 'node:test';",
    "import { a } from '../src/a.ts';",
    "test('a', () => { appendFileSync('.ran.log', 'a\\n'); if (a < 0) throw Error('bad'); });",
    '',
  ].join('\n'));
  writeFileSync(join(app, 'tests/b.test.ts'), [
    "import { appendFileSync } from 'node:fs';",
    "import test from 'node:test';",
    "import { b } from '../src/b.ts';",
    "test('b', () => { appendFileSync('.ran.log', 'b\\n'); if (b < 0) throw Error('bad'); });",
    '',
  ].join('\n'));
  writeFileSync(join(app, '.gitignore'), '.ran.log\n');
  const commit = (msg = 'commit') => {
    git('add', '-A');
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', msg);
  };
  commit('init');
  const cli = (args) => spawnSync(process.execPath, [bin, '--project', app, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  const readRan = () => (existsSync(join(app, '.ran.log')) ? readFileSync(join(app, '.ran.log'), 'utf8').trim().split(/\r?\n/).filter(Boolean).sort() : []);
  const clearRan = () => rmSync(join(app, '.ran.log'), { force: true });
  return { dir, app, env, git, commit, cli, readRan, clearRan };
}

test('changing one test file runs one file, --all runs all, reach: direct narrows selection, and --ship runs all in production', t => {
  const { app, cli, readRan, clearRan } = makeProject(t, { withTestFiles: true, phase: 'production' });

  // 1. Change tests/a.test.ts -> only tests/a.test.ts runs
  writeFileSync(join(app, 'tests/a.test.ts'), readFileSync(join(app, 'tests/a.test.ts'), 'utf8') + '// touch\n');
  const list1 = cli(['gate', '--list']);
  assert.equal(list1.status, 0, list1.stderr);
  assert.equal(list1.stdout.trim(), 'tests/a.test.ts');

  clearRan();
  const g1 = cli(['gate']);
  assert.equal(g1.status, 0, g1.stdout + g1.stderr);
  assert.deepEqual(readRan(), ['a']);

  // 2. --all runs both files
  clearRan();
  const gAll = cli(['gate', '--all', '--fresh']);
  assert.equal(gAll.status, 0, gAll.stdout + gAll.stderr);
  assert.deepEqual(readRan(), ['a', 'b']);

  // 3. Change src/a.ts: chain reach selects both a and b; reach: direct selects only a
  writeFileSync(join(app, 'src/a.ts'), 'export const a = 2;\n');
  const listChain = cli(['gate', '--list']);
  assert.equal(listChain.status, 0, listChain.stderr);
  assert.deepEqual(listChain.stdout.trim().split(/\r?\n/).sort(), ['tests/a.test.ts', 'tests/b.test.ts']);

  writeFileSync(join(app, '.cairvio/levels.json'), JSON.stringify({ phase: 'production', reach: 'direct' }, null, 2) + '\n');
  const listDirect = cli(['gate', '--list']);
  assert.equal(listDirect.status, 0, listDirect.stderr);
  assert.equal(listDirect.stdout.trim(), 'tests/a.test.ts');

  clearRan();
  const gDirect = cli(['gate', '--fresh']);
  assert.equal(gDirect.status, 0, gDirect.stdout + gDirect.stderr);
  assert.deepEqual(readRan(), ['a']);

  // 4. --ship in production still runs everything even with reach: direct
  clearRan();
  const gShip = cli(['gate', '--ship', '--fresh']);
  assert.equal(gShip.status, 0, gShip.stdout + gShip.stderr);
  assert.deepEqual(readRan(), ['a', 'b']);
});

test('without commands.testFiles gate runs full suite and explains why', t => {
  const { app, cli, readRan, clearRan } = makeProject(t, { withTestFiles: false, phase: 'prototype' });
  writeFileSync(join(app, 'tests/a.test.ts'), readFileSync(join(app, 'tests/a.test.ts'), 'utf8') + '// touch\n');
  clearRan();
  const g = cli(['gate']);
  assert.equal(g.status, 0, g.stdout + g.stderr);
  assert.deepEqual(readRan(), ['a', 'b']);
  assert.match(g.stdout, /testFiles/);
});

test('review refuses a partial gate when production phase requires a full gate', t => {
  const { dir, app, env, git } = makeProject(t, { withTestFiles: true, phase: 'production' });
  const wt = join(dir, 'app-feat');
  git('worktree', 'add', '-q', '-b', 'feat', wt, 'main');
  writeFileSync(join(wt, 'src/a.ts'), 'export const a = 9;\n');
  execFileSync('git', ['add', '-A'], { cwd: wt, env, windowsHide: true });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'update a'], { cwd: wt, env, windowsHide: true });
  const wtCli = (args) => spawnSync(process.execPath, [bin, '--project', wt, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });

  // Partial gate passes
  const partial = wtCli(['gate']);
  assert.equal(partial.status, 0, partial.stdout + partial.stderr);

  // Review must refuse because production requires a full gate
  const rev1 = wtCli(['review']);
  assert.notEqual(rev1.status, 0, rev1.stdout + rev1.stderr);
  assert.match(rev1.stderr, /cairvio gate/);

  // Full gate satisfies review (passes gatePassed check and reaches Independent review required)
  const full = wtCli(['gate', '--all']);
  assert.equal(full.status, 0, full.stdout + full.stderr);
  const rev2 = wtCli(['review']);
  assert.match(rev2.stdout, /Independent review required\./);
});

test('cairvio new sets commands.testFiles for Node test runner', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-new-tf-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  const dest = join(dir, 'demo');
  const res = spawnSync(process.execPath, [bin, 'new', dest, '--lang', 'typescript'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const cfg = JSON.parse(readFileSync(join(dest, 'cairvio.json'), 'utf8'));
  assert.ok(cfg.commands?.testFiles, 'expected commands.testFiles to be set');
  assert.match(cfg.commands.testFiles, /--test/);
});
