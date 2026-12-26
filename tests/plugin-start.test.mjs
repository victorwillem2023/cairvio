// A plugin that says what a project can be made in: it starts one, knows one, and says how it is checked. Only after the owner's yes.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { PLUGIN_SCHEMA, reach, readPlugin } from '../src/plugin-format.mjs';

const bin = join(import.meta.dirname, '..', 'bin', 'cairvio.mjs'), love = join(import.meta.dirname, '../templates/plugins/love');
const START = { title: 'Wren', kind: 'game', in: ['main.wren'], code: ['.wren'], test: 'node -e 1' };
const plugin = (start, files = { 'main.wren': 'System.print("{{name}}")\n' }) => ({
  'plugin.json': JSON.stringify({ $schema: PLUGIN_SCHEMA, name: 'wren', description: 'Games in Wren.' }), 'com.cairvio/start/start.json': JSON.stringify(start),
  ...Object.fromEntries(Object.entries(files).map(([f, text]) => [`com.cairvio/start/files/${f}`, text])),
});

const AGENT = ['NODE_TEST_CONTEXT', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'AI_AGENT', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'CODEX_CI', 'OPENCODE', 'ANTIGRAVITY_AGENT', 'PI_SESSION_ID', 'CAIRVIO_AGENT'];

function place(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-start-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const put = (under, all) => { for (const [f, text] of Object.entries(all)) { const at = join(dir, under, f); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); } return join(dir, under); };
  const own = Object.fromEntries(Object.entries(process.env).filter(([k]) => !AGENT.includes(k))), env = { ...own, CAIRVIO_HOME: join(dir, 'home'), LOCALAPPDATA: join(dir, 'local') };
  const run = (cwd, args, more = {}) => spawnSync(process.execPath, [bin, ...args], { cwd: join(dir, cwd), env: { ...env, ...more }, encoding: 'utf8', windowsHide: true });
  return { dir, put, run, settings: at => JSON.parse(readFileSync(join(dir, at, 'cairvio.json'), 'utf8')) };
}

test('a plugin of your own starts a project only after your yes, for exactly what you saw', t => {
  const { dir, put, run, settings } = place(t), from = put('wren', plugin(START));
  assert.match(run('.', ['new', 'game', '--with', 'wren']).stderr, /There is no plugin "wren" here.*love/);
  assert.equal(run('.', ['plugin', 'add', from]).status, 0);
  assert.match(run('.', ['new', 'game', '--with', 'wren']).stderr, /has not said yes/);
  const { print } = JSON.parse(run('.', ['plugin', 'look', 'wren', '--json']).stdout);
  // an agent can't give the yes itself, and another print is not what was shown
  assert.match(run('.', ['new', 'game', '--with', 'wren', '--as', print], { CLAUDECODE: '1' }).stderr, /has not said yes/);
  assert.match(run('.', ['new', 'game', '--with', 'wren', '--as', '0'.repeat(64)]).stderr, /has not said yes/);
  assert.equal(existsSync(join(dir, 'game')), false);
  const made = run('.', ['new', 'My Game', '--with', 'wren', '--as', print]);
  assert.equal(made.status, 0, made.stderr);
  assert.equal(readFileSync(join(dir, 'My Game/main.wren'), 'utf8'), 'System.print("my-game")\n');
  const { language, madeWith, commands } = settings('My Game');
  assert.deepEqual([language, madeWith, commands], ['other', { title: 'Wren', kind: 'game', code: ['.wren'], in: ['main.wren'] }, { test: 'node -e 1' }]);
});

test('a project somebody has is known by a plugin that is on, and not by one that is off', t => {
  const { dir, put, run, settings } = place(t), from = put('wren', plugin(START));
  for (const at of ['a', 'b']) { put(at, { 'main.wren': '1\n' }); execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: join(dir, at) }); }
  run('.', ['plugin', 'add', from]);
  assert.equal(run('a', ['init']).status, 0);
  assert.equal(settings('a').language, 'typescript');
  const { print } = JSON.parse(run('b', ['plugin', 'look', 'wren', '--json']).stdout);
  assert.equal(run('b', ['plugin', 'on', 'wren', '--as', print]).status, 0);
  assert.equal(run('b', ['init']).status, 0);
  assert.deepEqual([settings('b').madeWith.title, settings('b').commands.test], ['Wren', 'node -e 1']);
});

test('a plugin for a language Cairvio knows keeps all checks of that language', t => {
  const { put, run, settings } = place(t);
  const from = put('wren', plugin({ title: 'Bevy', kind: 'game', language: 'rust' }, { 'Cargo.toml': '[package]\nname = "{{name}}"\n', 'src/main.rs': 'fn main() {}\n' }));
  run('.', ['plugin', 'add', from]);
  const { print } = JSON.parse(run('.', ['plugin', 'look', 'wren', '--json']).stdout);
  assert.equal(run('.', ['new', 'game', '--with', 'wren', '--as', print]).status, 0);
  assert.deepEqual([settings('game').language, settings('game').madeWith, settings('game').commands], ['rust', undefined, { test: 'cargo test', typecheck: 'cargo check' }]);
});

test('what a start may not bring is said, and then there is no start', t => {
  const { dir, put } = place(t);
  const wrong = (start, files) => { rmSync(join(dir, 'p'), { recursive: true, force: true }); const p = readPlugin(put('p', plugin(start, files))); assert.equal(p.start, null); return p.problems.join(' '); };
  for (const f of ['.claude/settings.json', '.git/hooks/pre-commit', 'cairvio.json', '.cairvio/levels.json', 'CLAUDE.md', 'game/AGENTS.md', '.github/workflows/a.yml', '.npmrc']) assert.match(wrong(START, { [f]: 'x' }), /only Cairvio or you/, f);
  assert.match(wrong({ ...START, skip: ['**'] }), /"skip"/);
  assert.match(wrong({ ...START, language: 'rust' }), /only for something/);
  assert.match(wrong({ title: 'Bevy', language: 'rust', typecheck: 'node -e 1' }), /"typecheck" is only for something/);
  assert.match(wrong({ ...START, test: 'a\nb' }), /one command/);
  assert.match(wrong({ ...START, levels: {} }), /does not belong/);
  assert.match(reach(readPlugin(put('q', plugin(START)))).join(' '), /Can start a new project in Wren.*Runs at each check of such a project: “node -e 1”/);
});

test('a LÖVE game starts with the free plugin that comes with Cairvio', t => {
  const { dir, run, settings } = place(t);
  assert.deepEqual(readPlugin(love).problems, []);
  const made = run('.', ['new', 'coins', '--with', 'love']);
  assert.equal(made.status, 0, made.stderr);
  assert.deepEqual([settings('coins').madeWith.title, settings('coins').commands], ['LÖVE', { test: 'npm test', typecheck: 'node tools/check.mjs' }]);
  assert.match(readFileSync(join(dir, 'coins/game/conf.lua'), 'utf8'), /title = "coins"/);
});
