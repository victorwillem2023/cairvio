// While a project is young the checks on the shape of the code advise. Once it is built on, what a change adds stops, and what was
// there before may stay. A Godot game's scripts are read like any other code.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { functionsIn } from '../payload/workflow/tools/lib/funclen.mjs';
import { badGodotNames } from '../payload/workflow/tools/lib/naming.mjs';

const bin = join(import.meta.dirname, '..', 'bin', 'cairvio.mjs');
const long = (name, n = 70) => `export function ${name}(a: number): number {\n${Array.from({ length: n }, (_, i) => `  a += ${i} * ${name.length};`).join('\n')}\n  return a;\n}\n`;
const LEVELS = { '.cairvio/levels.json': '{ "phase": "prototype" }\n' };

/** A project with these files on main, and a branch to work on. */
function project(t, lang, files) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-new-code-'))), root = join(dir, 'p');
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const { NODE_TEST_CONTEXT: _, ...own } = process.env, env = { ...own, CAIRVIO_HOME: join(dir, 'home') };
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', ...a], { cwd: root, env, windowsHide: true });
  const put = (all) => { for (const [f, text] of Object.entries(all)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); } };
  const run = (...a) => spawnSync(process.execPath, [bin, ...a], { cwd: root, env, encoding: 'utf8', windowsHide: true });
  put(files);
  git('init', '-q', '-b', 'main');
  const init = run('init', '--lang', lang);
  assert.equal(init.status, 0, init.stdout + init.stderr);
  if (lang === 'typescript') run('config', 'set', 'project.commands.typecheck', 'node --version');
  put(LEVELS); git('add', '-A'); git('commit', '-qm', 'start'); git('checkout', '-qb', 'work');
  return { root, put, git, run, gate: () => { const r = run('gate'); return { status: r.status, out: r.stdout + r.stderr }; } };
}
const few = (n, more = {}) => ({ 'package.json': '{ "name": "p", "type": "module", "scripts": { "test": "node --test", "typecheck": "node --version" } }\n', ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`src/part-${i}.ts`, `export const part${i} = ${i};\n`])), ...more });

test('a first version may be rough: the checks only advise', t => {
  const { put, gate } = project(t, 'typescript', few(4));
  put({ 'src/BadName.ts': long('doAll') });
  const { out } = gate();
  assert.match(out, /^adv  functions/m);
  assert.match(out, /^adv  naming/m);
});

test('once it is built on, new code stops, and code from before may stay, grow and move', t => {
  const { put, git, gate } = project(t, 'typescript', few(10, { 'src/OldName.ts': long('oldOne'), 'src/ring-a.ts': "import './ring-b.ts';\n", 'src/ring-b.ts': "import './ring-a.ts';\n" }));
  put({ 'src/OldName.ts': long('oldOne', 75), 'src/part-1.ts': 'export const part1 = 11;\n' });
  const before = gate();
  assert.match(before.out, /^adv  functions/m);
  assert.match(before.out, /^adv  naming/m);
  assert.doesNotMatch(before.out, /CONVENTIONS/, 'no page is named that the project does not have');
  mkdirSync(join(git('rev-parse', '--show-toplevel').toString().trim(), 'src/old'));
  git('mv', 'src/OldName.ts', 'src/old/OldName.ts');
  assert.match(gate().out, /^adv  naming/m, 'a move keeps its name');

  put({ 'src/new-one.ts': long('newOne') });
  const functions = gate();
  assert.equal(functions.status, 1);
  assert.match(functions.out, /^FAIL functions/m);
  assert.match(functions.out, /src\/new-one\.ts:newOne is \d+ lines/);
  assert.doesNotMatch(functions.out, /oldOne is/, 'only what is new is named');
  assert.match(functions.out, /What was there before may stay/);

  put({ 'src/new-one.ts': "import './part-1.ts';\n", 'src/part-1.ts': "import './new-one.ts';\n" });
  const circle = gate();
  assert.match(circle.out, /^FAIL circles/m);
  assert.doesNotMatch(circle.out, /ring-a/);

  put({ 'src/new-one.ts': 'export const BadThing_x = 1;\n', 'src/part-1.ts': 'export const part1 = 1;\n' });
  assert.match(gate().out, /^FAIL naming/m);
  put({ '.cairvio/levels.json': '{ "phase": "prototype", "checks": { "naming": "advise" } }\n' });
  assert.match(gate().out, /^adv  naming/m, "the owner's own line wins");
});

test("a Godot game's scripts are read, and what others made is not", t => {
  const body = (name) => `func ${name}() -> void:\n${Array.from({ length: 70 }, (_, i) => `\tprint(${i})`).join('\n')}\n`;
  const { put, gate } = project(t, 'godot', { 'project.godot': '[application]\nrun/main_scene="res://main.tscn"\n', 'main.tscn': '[gd_scene]\n', 'addons/theirs/BadTheirs.gd': body('Theirs'), ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`player/part_${i}.gd`, 'extends Node\n'])) });
  put({ 'player/part_1.gd': 'extends Node\n\nfunc _ready() -> void:\n\tpass\n' });
  const fine = gate();
  assert.equal(fine.status, 0, fine.out);
  for (const name of ['size', 'functions', 'nesting', 'naming', 'copies']) assert.match(fine.out, new RegExp(`^ok   ${name} `, 'm'));
  for (const name of ['layers', 'circles', 'reuse']) assert.match(fine.out, new RegExp(`^off  ${name} \\(not checked\\)`, 'm'));
  put({ 'player/jump.gd': `extends Node\n\n${body('jump')}` });
  assert.match(gate().out, /FAIL functions[^]*player\/jump\.gd:jump is 71 lines/);
  put({ 'player/jump.gd': 'extends Node\n\nfunc doJump() -> void:\n\tpass\n' });
  assert.match(gate().out, /FAIL naming[^]*the function "doJump" is not snake_case/);
});

test('functions and names in a Godot script', () => {
  const text = 'class_name big_player\nsignal hit\nsignal WasHit\n\n@rpc("any_peer") func _on_hit(a: int) -> void:\n\tif a:\n\t\tpass\n# a note at the edge\n\tprint(a)\n\nstatic func make() -> Node:\n\treturn null\n\nvar later = func(): pass\n';
  assert.deepEqual(functionsIn('a.gd', text).map((f) => [f.name, f.to - f.from + 1]), [['_on_hit', 5], ['make', 2]]);
  assert.deepEqual(badGodotNames('a.gd', text).map((n) => n.key), ['export|a.gd|WasHit', 'export|a.gd|big_player']);
});

test('a game that comes in with old code is not stopped by it, and new code is', t => {
  const old = `extends Node\n\n\nfunc old() -> void:\n${Array.from({ length: 600 }, (_, i) => `\tprint(${i})`).join('\n')}\n`;
  const { put, git, gate, run } = project(t, 'godot', { 'project.godot': '[application]\nrun/main_scene="res://main.tscn"\n', 'main.tscn': '[gd_scene]\n', 'player/BigOld.gd': old });
  put({ '.cairvio/levels.json': '{ "phase": "production" }\n' }); git('commit', '-qam', 'level');
  git('checkout', '-q', 'main'); git('merge', '-q', 'work'); git('checkout', '-qb', 'next');
  put({ 'player/small.gd': 'extends Node\n' });
  const first = gate();
  assert.match(first.out, /^ok   size .*only code from before this change breaks it, not recorded yet: cairvio gate --update-baseline/m);
  assert.match(first.out, /^ok   naming .*only code from before/m);
  assert.equal(first.status, 0, first.out);
  put({ 'player/small.gd': old });
  assert.match(gate().out, /^FAIL size[^]*player\/small\.gd is/m);
  put({ 'player/small.gd': 'extends Node\n', 'player/BigOld.gd': `${old}${Array.from({ length: 40 }, (_, i) => `\tprint(${i})`).join('\n')}\n` });
  assert.match(gate().out, /^FAIL size[^]*player\/BigOld\.gd/m, 'the old one may not grow');
  put({ 'player/BigOld.gd': old });
  // the owner records it once on main, and from then on it is held like everything else
  git('checkout', '-q', 'main');
  assert.equal(run('gate', '--update-baseline').status, 0);
  git('add', '-A'); git('commit', '-qm', 'recorded'); git('checkout', '-qB', 'next');
  put({ 'player/other.gd': 'extends Node\n' });
  const recorded = gate();
  assert.equal(recorded.status, 0, recorded.out);
  assert.doesNotMatch(recorded.out, /not recorded yet/);
});
