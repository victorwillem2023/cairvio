// Make a disposable, offline project. No changes to the caller's repository, settings or PATH.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runtimeRoot, version } from '../src/project.mjs';

if (Number(process.versions.node.split('.')[0]) < 26) throw Error('Use Node 26 or newer for this walkthrough.');
if (spawnSync('tsc --version', { shell: true, windowsHide: true }).status !== 0) throw Error('This TypeScript example needs tsc on PATH.');
const root = realpathSync(mkdtempSync(join(tmpdir(), 'Cairvio walkthrough ')));
const main = join(root, 'shop');
const session = main + '-discount';
const bin = join(runtimeRoot, 'bin/cairvio.mjs');
const env = { ...process.env, GIT_CONFIG_GLOBAL: join(root, 'empty.gitconfig'), CAIRVIO_HOME: join(root, 'home') };
for (const key of Object.keys(env)) if (key.startsWith('GIT_') && key !== 'GIT_CONFIG_GLOBAL') delete env[key];
const run = (cwd, program, ...args) => execFileSync(program, args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
const git = (...args) => run(main, 'git', ...args);
const cli = (cwd, ...args) => run(cwd, process.execPath, bin, ...args);
const write = (dir, path, text) => writeFileSync(join(dir, path), text + '\n');
const commit = (cwd, message) => {
  run(cwd, 'git', 'add', '-A');
  run(cwd, 'git', '-c', 'user.name=Cairvio demo', '-c', 'user.email=demo@example.invalid', 'commit', '-qm', message);
};
console.log(root);
mkdirSync(main);
git('init', '-q', '-b', 'main');
git('config', 'core.autocrlf', 'false');
for (const path of ['src', 'tests', '.claude']) mkdirSync(join(main, path));
write(main, 'cairvio.json', JSON.stringify({
  schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], agents: ['claude'],
  commands: { test: 'node --test tests/price.test.ts', typecheck: 'tsc --noEmit --target es2022 src/price.ts' },
}, null, 2));
write(main, '.claude/settings.json', cli(main, 'harness', '--print'));
write(main, 'src/price.ts', 'export function price(cents: number) {\n  return cents;\n}');
write(main, 'tests/price.test.ts', [
  "import assert from 'node:assert/strict';", "import test from 'node:test';",
  "import { price } from '../src/price.ts';", '',
  "test('small orders stay at full price', () => assert.equal(price(500), 500));",
].join('\n'));
commit(main, 'Start with standard pricing');
git('clone', '--quiet', '--bare', '.', '../origin.git');
git('remote', 'add', 'origin', '../origin.git');
git('fetch', '-q', 'origin');
cli(main, 'work', 'discount');
write(session, 'src/price.ts', 'export function price(cents: number) {\n  return cents > 1000 ? cents - 100 : cents;\n}');
commit(session, 'Discount eligible orders by one euro');
console.log(cli(join(session, 'src'), 'status'));
console.log('Affected tests: ' + cli(session, 'gate', '--list'));
console.log('\n1. The original suite misses the discount threshold.');
console.log(cli(session, 'gate').split('\n').at(-1));
appendFileSync(join(session, 'tests/price.test.ts'), [
  "test('below the threshold', () => assert.equal(price(999), 999));",
  "test('at the threshold', () => assert.equal(price(1000), 900));",
  "test('above the threshold', () => assert.equal(price(1001), 901));", '',
].join('\n'));
const failure = spawnSync(process.execPath, [bin, 'gate'], { cwd: session, env, encoding: 'utf8', windowsHide: true });
if (failure.status !== 1 || !failure.stdout.includes('FAIL tests')) throw Error(failure.stderr + failure.stdout);
console.log('\n2. The new boundary test caught the mistake. An order of 1000 cents should cost 900.');
console.log(failure.stdout.split('\n').find(line => line.includes('FAIL tests')));
write(session, 'src/price.ts', 'export function price(cents: number) {\n  return cents >= 1000 ? cents - 100 : cents;\n}');
commit(session, 'Include the threshold and test both sides');
console.log('\n3. The corrected session passes the shipping checks.');
console.log(cli(session, 'ship', '--check').split('\n').slice(-2).join('\n'));
console.log('\n' + cli(session, 'session', '--list'));
console.log('Run from the kit checkout with Node 26 and tsc on PATH:');
console.log('node bin/cairvio.mjs --project "' + session + '" gate');
