// A project in an engine or language Cairvio has no checks of its own for: known as what it is, checked where that can be, and never
// called fine where nobody looked.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { functionsIn } from '../payload/workflow/tools/lib/funclen.mjs';
import { wrongMadeWith } from '../src/other.mjs';

const bin = join(import.meta.dirname, '..', 'bin', 'cairvio.mjs');
function place(t, files) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-other-'))), root = join(dir, 'repo');
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const put = all => { for (const [f, text] of Object.entries(all)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); } };
  put(files);
  // without this one, a test that starts tests passes them all without running any
  const { NODE_TEST_CONTEXT: _, ...own } = process.env, env = { ...own, CAIRVIO_HOME: join(dir, 'home'), LOCALAPPDATA: join(dir, 'local') };
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', ...a], { cwd: root, env, windowsHide: true });
  git('init', '-q', '-b', 'main');
  const run = (...a) => spawnSync(process.execPath, [bin, ...a], { cwd: root, env, encoding: 'utf8', windowsHide: true });
  return { put, git, run, settings: () => JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8')) };
}
const said = r => r.stdout + r.stderr;
const GAMEMAKER = { 'Coins.yyp': '{ "name": "Coins", }\n', 'scripts/spin/spin.gml': 'function spin(a) {\n  return a + 1;\n}\n', 'objects/coin/Step_0.gml': 'x += 1;\n' };
const LOVE = { 'main.lua': 'function love.draw()\n  love.graphics.print("hi", 1, 1)\nend\n', 'conf.lua': 'function love.conf(t)\n  t.window.title = "Coins"\nend\n' };
/** Ninety lines in one function. */
const longLua = name => `local function ${name}(a)\n${'  a = a + 1\n'.repeat(90)}  return a\nend\n`;

test('a GameMaker game is known as one, and only what was read is called fine', t => {
  const { put, git, run, settings } = place(t, GAMEMAKER), init = run('init');
  assert.equal(init.status, 0, init.stderr);
  assert.match(init.stdout, /\(GameMaker, solo\)/);
  assert.match(init.stdout, /only GameMaker can say whether the code compiles/);
  assert.deepEqual([settings().language, settings().madeWith], ['other', { title: 'GameMaker', kind: 'game', code: ['.gml'], in: ['*.yyp'] }]);
  git('add', '-A'); git('commit', '-qm', 'init'); git('checkout', '-qb', 'work');
  put({ 'objects/coin/Step_0.gml': 'x += 2;\n' });
  const gate = run('gate');
  assert.equal(gate.status, 0, said(gate));
  assert.match(gate.stdout, /^off  typecheck \(only in GameMaker\)/m);
  for (const name of ['size', 'functions', 'nesting', 'copies']) assert.match(gate.stdout, new RegExp(`^ok   ${name} `, 'm'));
  for (const name of ['layers', 'circles', 'reuse', 'naming', 'errors']) assert.match(gate.stdout, new RegExp(`^off  ${name} \\(not checked\\) - .*a GameMaker game`, 'm'));
  assert.match(gate.stdout, /^ok   tests .*only whether the files are whole/m);
  // a merge that was not finished stops
  put({ 'objects/coin/Step_0.gml': '<<<<<<< HEAD\nx += 2;\n=======\nx += 3;\n>>>>>>> work\n' });
  assert.match(said(run('gate')), /has merge marks/);
});

test('a LÖVE game gets its functions measured, also beside its main folder', t => {
  const { put, git, run, settings } = place(t, LOVE);
  assert.equal(run('init').status, 0);
  assert.equal(settings().madeWith.title, 'LÖVE');
  git('add', '-A'); git('commit', '-qm', 'init'); git('checkout', '-qb', 'work');
  put({ 'enemies/bat.lua': longLua('fly') });
  const gate = run('gate');
  assert.match(gate.stdout, /functions[\s\S]*enemies\/bat\.lua:fly/);
});

test('a language Cairvio only knows by its files is no TypeScript project', t => {
  const { put, git, run, settings } = place(t, { 'src/main.zig': 'pub fn main() void {}\n', 'src/two.zig': 'const a = 1;\n', 'tool.js': '1;\n' });
  assert.equal(run('init').status, 0);
  assert.deepEqual([settings().madeWith.title, settings().madeWith.kind], ['Zig', 'app']);
  git('add', '-A'); git('commit', '-qm', 'init'); git('checkout', '-qb', 'work'); put({ 'src/two.zig': 'const a = 2;\n' });
  const gate = run('gate');
  assert.equal(gate.status, 0, said(gate));
  assert.match(gate.stdout, /^off  typecheck \(not checked\)/m);
  assert.match(gate.stdout, /^off  functions \(not checked\) - .*this Zig project/m);
  assert.match(gate.stdout, /^ok   size /m);
});

test('something Cairvio never heard of can be named, with a test of its own', t => {
  const { run, settings } = place(t, { 'a.wren': 'System.print(1)\n' });
  assert.match(said(run('init', '--made-with', 'Wren')), /doesn't know Wren yet.*--code/);
  assert.match(said(run('init', '--lang', 'other')), /--made-with/);
  assert.equal(run('init', '--made-with', 'Wren', '--code', '.wren', '--test', 'node -e 1').status, 0);
  assert.deepEqual([settings().madeWith, settings().commands.test], [{ title: 'Wren', kind: 'app', code: ['.wren'] }, 'node -e 1']);
});

test('web, Python, Go and Rust projects stay what they were', t => {
  const is = files => { const p = place(t, files); assert.equal(p.run('init').status, 0); return p.settings().language; };
  assert.equal(is({ 'index.html': '<p>\n', 'a.js': '1;\n', 'one.lua': 'x = 1\n' }), 'typescript');
  assert.equal(is({ 'package.json': '{"dependencies":{"a":"1"}}', ...LOVE, 'three.lua': '' }), 'typescript');
  assert.equal(is({ 'Cargo.toml': '[package]\nname = "a"\n', 'x.lua': '', 'y.lua': '' }), 'rust');
  assert.equal(is({ 'README.md': 'hi\n' }), 'typescript');
});

test('what a project is made with holds only plain names', () => {
  assert.equal(wrongMadeWith({ title: 'LÖVE', code: ['.lua'] }), null);
  for (const m of [null, {}, { title: 'A' }, { title: 'A`${1}', code: ['.a'] }, { title: 'A', code: ['a*'] }, { title: 'A', code: [] }, { title: 'A', code: ['.a'], in: ['../x'] }, { title: 'A', code: ['.a'], run: 'x' }]) assert.ok(wrongMadeWith(m), JSON.stringify(m));
});

test('functions in Lua and GameMaker are found by how they are written there', () => {
  const names = (f, text) => functionsIn(f, text).map(x => `${x.name} ${x.from}-${x.to}`);
  assert.deepEqual(names('a.lua', 'function M.go(a)\n  if a then\n    b()\n  end\nend\nlocal one = function() return 1 end\nM.two = function(b)\n  c()\nend\n'), ['M.go 0-4', 'M.two 6-8']);
  assert.deepEqual(names('a.gml', 'function Coin() constructor {\n  static spin = function(a) {\n    x += a;\n  }\n}\n'), ['Coin 0-4', 'spin 1-3']);
});

test('checking less of it is a looser rule, which only the owner accepts', t => {
  const { put, git, run, settings } = place(t, LOVE);
  assert.equal(run('init').status, 0);
  git('add', '-A'); git('commit', '-qm', 'init'); git('checkout', '-qb', 'work');
  put({ 'cairvio.json': `${JSON.stringify({ ...settings(), madeWith: { ...settings().madeWith, code: ['.luau'] } }, null, 2)}\n` });
  assert.match(run('gate').stdout, /FAIL loosened[\s\S]*size > include: no longer has \*\*\/\*\.lua/);
});
