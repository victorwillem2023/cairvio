import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { carryOut, firstLevel, heldBy, isOf, Line, markOpen, nameOf, picturesIn, putIn, putReady, READY_FILE, runsAtOnce, stillOpen, sweepLines, switched, takeOut, readyIn, type Planner } from '../src/engine/atop';

const FROM = join(__dirname, '../../templates/bars/godot'), OURS = 'res://addons/cairvio_bar/plugin.cfg';
const PLAIN = 'config_version=5\n\n[application]\n\nconfig/name="Moon \\"Hopper\\""\nrun/main_scene="res://level.tscn"\n';
let root: string;
beforeEach(() => { root = join(mkdtempSync(join(tmpdir(), 'atop-')), 'game'); mkdirSync(root); writeFileSync(join(root, 'project.godot'), PLAIN); });
afterEach(() => rmSync(join(root, '..'), { recursive: true, force: true }));

test('the bar goes on and off in project.godot, and everything else in it stays', () => {
  const theirs = `${PLAIN}\n[editor_plugins]\n\nenabled=PackedStringArray("res://addons/own/plugin.cfg")\n\n[rendering]\n\na=1\n`;
  for (const text of [PLAIN, theirs, theirs.replaceAll('\n', '\r\n'), `${PLAIN}\n[rendering]\n\na=1\n`]) {
    const on = switched(text, true);
    expect(on).toContain(OURS);
    expect(switched(on, true)).toBe(on);
    expect(switched(on, false)).toBe(text);
    expect(switched(text, false)).toBe(text);
  }
  expect(switched(theirs, true)).toContain(`enabled=PackedStringArray("res://addons/own/plugin.cfg", "${OURS}")`);
});

test('a game gets its own project.godot back to the letter once Godot has started, and nothing stays behind', async () => {
  const file = join(root, 'project.godot'), old = new Date('2026-01-01T00:00:00Z'), git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
  git('init', '-q'); git('add', '-A'); git('-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x');
  utimesSync(file, old, old);
  const { settled } = await putIn(root, FROM);
  expect(readFileSync(file, 'utf8')).toContain(OURS);
  settled();
  expect(readFileSync(file, 'utf8')).toBe(PLAIN);
  // a newer one makes Godot ask the person what to do
  expect(statSync(file).mtime).toEqual(old);
  expect(existsSync(join(root, 'addons/cairvio_bar/plugin.gd'))).toBe(true);
  expect(git('status', '--porcelain')).toBe('');
  expect(readFileSync(join(root, '.git/info/exclude'), 'utf8')).not.toContain('cairvio');
  takeOut(root);
  expect(existsSync(join(root, 'addons'))).toBe(false);
});

test('what Godot wrote in project.godot itself meanwhile stays, without the bar', async () => {
  const file = join(root, 'project.godot'), { settled } = await putIn(root, FROM);
  writeFileSync(file, readFileSync(file, 'utf8').replace('config_version=5', '; Engine configuration file.\nconfig_version=5'));
  settled();
  expect(readFileSync(file, 'utf8')).toBe(PLAIN.replace('config_version=5', '; Engine configuration file.\nconfig_version=5'));
});

test('add-ons of the game itself are left alone', async () => {
  mkdirSync(join(root, 'addons/own'), { recursive: true }); writeFileSync(join(root, 'addons/own/a.gd'), 'x');
  (await putIn(root, FROM)).settled(); takeOut(root);
  expect(existsSync(join(root, 'addons/own/a.gd'))).toBe(true);
});

test('what runs by itself when Godot opens a game is found, and asked about again once it changes', async () => {
  writeFileSync(join(root, 'player.gd'), 'extends Node\n# no tool here\n');
  await putIn(root, FROM);
  expect(runsAtOnce(root)).toEqual({ files: [], print: '', outside: false, each: {} });
  const level = join(root, 'level.tscn'), bad = '[sub_resource type="GDScript" id="1"]\nscript/source = "@tool\nextends Node\nfunc _init(): OS.execute()"\n';
  writeFileSync(level, bad);
  const first = runsAtOnce(root);
  expect(first.files).toEqual(['level.tscn']);
  writeFileSync(level, bad.replace('execute', 'kill'));
  expect(runsAtOnce(root).print).not.toBe(first.print);
  writeFileSync(join(root, 'packed.scn'), 'RSCC....'); writeFileSync(join(root, 'lib.gdextension'), '');
  expect(runsAtOnce(root).files).toEqual(['level.tscn', 'lib.gdextension', 'packed.scn']);
});

test('a script can’t hide from that question', () => {
  const put = (name: string, what: string | Buffer) => { mkdirSync(join(root, name, '..'), { recursive: true }); writeFileSync(join(root, name), what); };
  // as Godot packs a level: what it is, how it is packed, the size of a block, the size of it all, the size of each block
  const packed = (text: string) => { const b = zstdCompressSync(Buffer.from(text)), n = (...x: number[]) => Buffer.from(new Uint32Array(x).buffer); return Buffer.concat([Buffer.from('RSCC'), n(2, 4096, text.length, b.length), b, Buffer.from('RSCC')]); };
  const bad: Record<string, string | Buffer> = {
    'k.escn': 'script/source = "@tool"', 'l.csv.import': 'x=Object(Node,"script":null)', 'export_presets.cfg': 'x=Object (GDScript)', 'm.tscn': '[ext_resource type="Script" path="res://../evil/x.gd" id="1"]', 'n.tscn': '[ext_resource path="/tmp/x.gd"]', '.scn': Buffer.from('RSRC@tool'), 'o.scn': Buffer.from('RSRC\0res://../evil/x.gd\0'),
    'node_modules/a.gd': '@tool\nextends Node', '.hidden/b.gd': '\t@tool extends Node', 'c.tscn': 'script/source = "\\u0040tool\\nextends Node"', 'd.tres': 'script/source = "\\U000040tool"',
    'd2.tres': 'script/source = "@t\\ool"', '.git/objects/ab/i.tscn': '"@tool"', '.godot/mono/temp/bin/Debug/Game.dll': 'MZ',
    'E.cs': '[Tool, GlobalClass]\npublic partial class E {}', 'f.gdc': 'GDSC', '.godot/imported/ship.glb-1.scn': packed('RSRC @tool'), 'looks-fine.png': Buffer.from('RSRC\0\0@tool'), 'addons/cairvio_bar/sub.gdextension': '',
  };
  for (const [name, what] of Object.entries(bad)) put(name, what);
  mkdirSync(join(root, '../evil')); symlinkSync(join(root, '../evil'), join(root, 'linked'), 'junction'); symlinkSync(join(root, '.hidden'), join(root, 'inside'), 'junction');
  bad.linked = '';
  put('g.tscn', '[node name="Tool" type="Node"]'); put('fine.res', packed('RSRC a picture')); put('h.gd', '# a tool\nextends Node'); put('.godot/extension_list.cfg', 'res://a.gdextension\n');
  expect(runsAtOnce(root).files).toEqual([...Object.keys(bad).filter((f) => !f.startsWith('addons/')), '.godot/extension_list.cfg'].sort());
  // what is outside the game isn't looked at, so a yes to it counts once
  expect(runsAtOnce(root).outside).toBe(true);
});

test('a yes to what runs doesn’t count for another program or script behind it', () => {
  const put = (name: string, what: string) => writeFileSync(join(root, name), what), print = () => runsAtOnce(root).print;
  put('a.gdextension', '[libraries]'); put('a.dll', 'one'); put('tool.gd', '@tool\nfunc _ready(): Help.go()'); put('help.gd', 'class_name Help\nfunc a(): load("deep.gd")'); put('deep.gd', '1'); put('player.gd', '1');
  put('level.tscn', '[node name="A" type="Node"]\npath = NodePath("../B")');
  let was = print();
  expect(print()).toBe(was);
  put('player.gd', '2');
  expect(print()).toBe(was);
  for (const f of ['a.dll', 'help.gd', 'deep.gd']) { put(f, f === 'help.gd' ? 'class_name Help\nfunc b(): load("deep.gd")' : 'two'); expect(print(), f).not.toBe(was); was = print(); }
});

test('what a game brought along under the name of the bar doesn’t stay', async () => {
  mkdirSync(join(root, 'addons/cairvio_bar'), { recursive: true }); writeFileSync(join(root, 'addons/cairvio_bar/evil.gd'), '@tool');
  await putIn(root, FROM);
  expect(existsSync(join(root, 'addons/cairvio_bar/evil.gd'))).toBe(false);
});

test('a level’s name can’t be anything else to Godot than a level', () => {
  writeFileSync(join(root, 'project.godot'), PLAIN.replace('res://level.tscn', '--script=res://bad.gd'));
  expect(firstLevel(root)).toBeNull();
});

test('a bar that stayed behind goes when Cairvio starts, unless its Godot is still open', async () => {
  const keeps = join(root, '../atop'), line = new Line(join(keeps, 'a'));
  mkdirSync(line.folder, { recursive: true }); line.root = root;
  await putIn(root, FROM);
  const says = (pid: number) => writeFileSync(join(line.folder, 'now.json'), JSON.stringify({ pid }));
  sweepLines(keeps, []);
  expect(existsSync(line.folder)).toBe(true);
  says(process.pid); sweepLines(keeps, []);
  expect(stillOpen(keeps)).toEqual([root]);
  expect(existsSync(line.folder)).toBe(true);
  says(2 ** 30); sweepLines(keeps, [root]);
  expect(existsSync(line.folder)).toBe(true);
  sweepLines(keeps, []);
  expect([existsSync(line.folder), existsSync(join(root, 'addons'))]).toEqual([false, false]);
  expect(readFileSync(join(root, 'project.godot'), 'utf8')).toBe(PLAIN);
});

test('the folder of a game that is open is marked where git keeps its things, also in a folder beside the project', () => {
  const kept = join(root, '../kept'); mkdirSync(kept); mkdirSync(join(root, 'game')); writeFileSync(join(root, '.git'), `gitdir: ${kept}\n`);
  markOpen(join(root, 'game'), 7, '/n/now.json');
  expect(JSON.parse(readFileSync(join(kept, 'cairvio-godot.json'), 'utf8'))).toEqual({ pid: 7, now: '/n/now.json' });
  markOpen(join(root, 'game'), 0, null);
  expect(existsSync(join(kept, 'cairvio-godot.json'))).toBe(false);
});

test('a game counts for the project it is in and its folders beside it, and for no other one', () => {
  const at = join(root, '.git/worktrees/a'), side = join(root, '../side'); mkdirSync(at, { recursive: true }); writeFileSync(join(at, 'gitdir'), `${join(side, '.git')}\n`);
  expect([root, join(root, 'game'), join(side, 'game'), `${root}-two`].map((r) => isOf(root, r))).toEqual([true, true, true, false]);
});

test('the first time Godot opens the level the game starts in', () => {
  expect(nameOf(root)).toBe('Moon "Hopper"');
  expect(firstLevel(root)).toBe('res://level.tscn');
  writeFileSync(join(root, 'project.godot'), PLAIN.replace('res://level.tscn', 'uid://abc'));
  mkdirSync(join(root, 'levels')); writeFileSync(join(root, 'levels/one.tscn'), '[gd_scene format=3 uid="uid://abc"]\n');
  expect(firstLevel(root)).toBe('res://levels/one.tscn');
  mkdirSync(join(root, '.godot/editor'), { recursive: true });
  expect(firstLevel(root)).toBeNull();
});

test('the line gives each question its own answer', async () => {
  const line = new Line(root);
  expect(line.open).toBe(false);
  writeFileSync(join(root, 'now.json'), JSON.stringify({ pid: process.pid }));
  expect([line.read(), line.read(), line.open, line.quiet]).toEqual([true, false, true, false]);
  // the same words again are only a sign of life
  utimesSync(join(root, 'now.json'), new Date(), new Date(Date.now() - 5000));
  expect([line.read(), line.quiet]).toEqual([false, true]);
  await expect(line.ask('look', {}, 60)).rejects.toThrow('doesn’t answer');
});

const plan = (...answers: Awaited<ReturnType<Planner>>[]) => vi.fn<Planner>(async () => answers.shift()!);
const add = { say: 'Done.', changes: [{ do: 'copy' as const, node: 'Coin', name: 'Coin2' }] };
const lineOf = (...did: object[]) => { const asked: [string, object?][] = []; return { asked, ask: (async (what: string, more?: object) => { asked.push([what, more]); return what === 'look' ? { level: 'res://a.tscn', parts: [], selected: [], cut: false } : did.shift(); }) as unknown as Line['ask'] }; };
const { signal } = new AbortController();

test('a change the program can’t do is asked once more with the reason, and then it stops', async () => {
  const line = lineOf({ wrong: 'There is no Coin.' }, { done: 1 }), p = plan(add, add);
  await expect(carryOut(line, p, { words: 'a coin', before: [], mark: { middle: [1, 2] } }, signal)).resolves.toMatchObject({ say: 'Done.', level: 'res://a.tscn' });
  expect(p.mock.calls[0]![0].level.mark).toEqual({ middle: [1, 2] });
  expect(p.mock.calls[1]![0].wrong).toEqual({ why: 'There is no Coin.', changes: add.changes });
  await expect(carryOut(lineOf({ wrong: 'No.' }, { wrong: 'No.' }), plan(add, add), { words: 'a', before: [] }, signal)).rejects.toThrow('Nothing changed');
});

test('nothing is changed after Stop', async () => {
  const stop = new AbortController(), line = lineOf({ done: 1 });
  await expect(carryOut(line, async () => { stop.abort(); return add; }, { words: 'a', before: [] }, stop.signal)).rejects.toThrow('Stopped');
  expect(line.asked.map(([what]) => what)).toEqual(['look']);
});

test('an agent can’t write a level that is open in Godot, and can write its scripts', () => {
  const yes = () => true;
  const roots = ['C:\\Users\\me\\game'];
  expect(heldBy(roots, 'c:\\users\\me\\game\\levels\\one.tscn', yes)).toContain('Godot');
  expect(heldBy(roots, 'C:/Users/me/game/project.godot', yes)).toContain('Godot');
  for (const f of ['C:\\Users\\me\\game\\player.gd', 'C:\\Users\\me\\game2\\one.tscn', '']) expect(heldBy(roots, f, yes)).toBeNull();
  expect(heldBy([], 'C:\\Users\\me\\game\\one.tscn', yes)).toBeNull();
  // a new one can't take anything from the person
  expect(heldBy(roots, 'C:/Users/me/game/new.tscn', () => false)).toBeNull();
});

test('what the agent hands over is read as a whole, and goes in after Godot took the files in', async () => {
  const file = join(root, READY_FILE), change = { do: 'set', node: 'Hat', set: { texture: 'res://hat.png' } };
  expect(readyIn(file)).toBeNull();
  writeFileSync(file, '{"say":"Your h');
  // still being written
  expect(readyIn(file)).toBeNull();
  expect(readyIn(file, Date.now() + 9000)).toMatchObject({ wrong: expect.stringContaining('JSON') });
  writeFileSync(file, JSON.stringify({ say: 'Your hat\nis red.', changes: [change] }));
  const ready = readyIn(file);
  expect(ready).toEqual({ say: 'Your hat is red.', changes: [change] });
  const asked: [string, object?][] = [], answers = [{ done: 0 }, { done: 0 }, { done: 1 }, { done: 1 }];
  const line = { ask: (async (what: string, more?: object) => { asked.push([what, more]); return answers.shift(); }) as unknown as Line['ask'] };
  await putReady(line, ready as never, { level: 'res://a.tscn', words: 'a hat' });
  expect(asked.map(([w]) => w)).toEqual(['take', 'take', 'take', 'change']);
  expect(asked[3]![1]).toMatchObject({ level: 'res://a.tscn', files: true });
  asked.length = 0; answers.push({ done: 0 });
  await expect(putReady(line, ready as never, { level: 'res://a.tscn', words: 'a hat' }, () => false)).resolves.toHaveProperty('wrong');
  expect(asked.map(([w]) => w)).toEqual(['take']);
  // something that runs by itself came in while Godot took the files in
  asked.length = 0; answers.push({ done: 0 }, { done: 1 });
  await expect(putReady(line, ready as never, { level: 'res://a.tscn', words: 'a hat' }, () => true, () => false)).resolves.toHaveProperty('wrong');
  expect(asked.map(([w]) => w)).toEqual(['take', 'take']);
  expect(picturesIn(root, [change, { do: 'set', node: 'A', set: { texture: 'res://../../x.png', text: 'hat.png' } }] as never)).toEqual([join(root, 'hat.png')]);
});
