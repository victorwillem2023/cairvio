// The add-on of "Open in Godot" (templates/bars/godot) in a real Godot editor, without a window. Skipped where there is no Godot.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const godot = process.env.GODOT || 'godot', here = spawnSync(godot, ['--version'], { encoding: 'utf8' }).status === 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let root, box, editor, n = 0;
const ask = async (what, more = {}) => {
  const id = ++n, at = join(box, `ask-${id}.json`), back = join(box, `answer-${id}.json`);
  writeFileSync(`${at}.part`, JSON.stringify({ ...more, what })); renameSync(`${at}.part`, at);
  for (let i = 0; i < 400; i++) { if (existsSync(back)) return JSON.parse(readFileSync(back, 'utf8')); await wait(25); }
  throw Error(`Godot gave no answer to ${what}`);
};
const change = (...changes) => ask('change', { level: 'res://level.tscn', words: 'test', changes });
const parts = async () => (await ask('look')).parts;
const paths = async () => (await parts()).map((p) => p.path);

before(async () => {
  if (!here) return;
  root = mkdtempSync(join(tmpdir(), 'cairvio-bar-')); box = join(root, 'box');
  const game = join(root, 'game');
  mkdirSync(join(game, 'addons'), { recursive: true }); mkdirSync(box);
  cpSync(new URL('../templates/bars/godot', import.meta.url), join(game, 'addons', 'cairvio_bar'), { recursive: true });
  writeFileSync(join(game, 'project.godot'), 'config_version=5\n\n[application]\n\nconfig/name="Bar"\n\n[editor_plugins]\n\nenabled=PackedStringArray("res://addons/cairvio_bar/plugin.cfg", "res://addons/person/plugin.cfg")\n');
  mkdirSync(join(game, 'look')); writeFileSync(join(game, 'look', 'style.tres'), '[gd_resource type="StyleBoxFlat" format=3]\n\n[resource]\ncontent_margin_left = 1.0\n');
  writeFileSync(join(game, 'look', 'fade.tres'), '[gd_resource type="GradientTexture1D" format=3]\n\n[sub_resource type="Gradient" id="g"]\ncolors = PackedColorArray(0, 0, 0.5, 1, 1, 1, 0.5, 1)\n\n[resource]\ngradient = SubResource("g")\n');
  // does what a person does by hand in the inspector and the tabs
  mkdirSync(join(game, 'addons', 'person'));
  writeFileSync(join(game, 'addons', 'person', 'plugin.cfg'), '[plugin]\nname="person"\ndescription=""\nauthor=""\nversion="1"\nscript="person.gd"\n');
  writeFileSync(join(game, 'addons', 'person', 'person.gd'), `@tool
extends EditorPlugin
var style: Resource
var fade: Resource
func _process(_d: float) -> void:
	var at := OS.get_environment("CAIRVIO_BAR").path_join("style.json")
	if style == null: style = load("res://look/style.tres"); fade = load("res://look/fade.tres")
	if not FileAccess.file_exists(at): return
	var said := FileAccess.get_file_as_string(at).split(" ")
	DirAccess.remove_absolute(at)
	if said[0] in ["undo", "redo"]:
		var all := get_undo_redo()
		var past := all.get_history_undo_redo(all.get_object_history_id(EditorInterface.get_edited_scene_root()))
		if said[0] == "undo": past.undo()
		else: past.redo()
		return
	if said[0] == "open": EditorInterface.open_scene_from_path(said[1]); return
	var undo := get_undo_redo()
	if said[0] == "fade":
		undo.create_action("fade"); undo.add_do_property(fade.gradient, "colors", PackedColorArray([Color.RED, Color.WHITE])); undo.add_undo_property(fade.gradient, "colors", fade.gradient.colors); undo.commit_action(); return
	undo.create_action("style"); undo.add_do_property(style, "content_margin_left", float(said[0])); undo.add_undo_property(style, "content_margin_left", style.content_margin_left); undo.commit_action()
	if said.size() > 1: EditorInterface.save_scene()
`);
  writeFileSync(join(game, 'enemy.tscn'), '[gd_scene format=3]\n[node name="Enemy" type="Node2D"]\n[node name="Body" type="Node2D" parent="."]\n');
  writeFileSync(join(game, 'level.tscn'), '[gd_scene format=3]\n[ext_resource type="PackedScene" path="res://enemy.tscn" id="1"]\n[node name="Level" type="Node2D"]\n[node name="A" type="Node2D" parent="."]\n[node name="B" type="Node2D" parent="."]\n[node name="C" type="Node2D" parent="."]\n[node name="D" type="Node2D" parent="."]\n[node name="Enemy" parent="." instance=ExtResource("1")]\n[node name="Name" type="Label" parent="Enemy"]\ntext = "mine"\n[node name="Rich" type="RichTextLabel" parent="."]\n[node name="Boxes" type="Control" parent="."]\nlayout_mode = 3\nanchors_preset = 0\noffset_right = 800.0\noffset_bottom = 600.0\n[node name="Free" type="ColorRect" parent="Boxes"]\nlayout_mode = 0\noffset_left = 10.0\noffset_top = 20.0\noffset_right = 110.0\noffset_bottom = 70.0\n[node name="Mid" type="ColorRect" parent="Boxes"]\nlayout_mode = 1\nanchors_preset = 8\nanchor_left = 0.5\nanchor_top = 0.5\nanchor_right = 0.5\nanchor_bottom = 0.5\noffset_left = -50.0\noffset_top = -50.0\noffset_right = 50.0\noffset_bottom = 50.0\ngrow_horizontal = 2\ngrow_vertical = 2\n[node name="Full" type="ColorRect" parent="Boxes"]\nlayout_mode = 1\nanchors_preset = 15\nanchor_right = 1.0\nanchor_bottom = 1.0\ngrow_horizontal = 2\ngrow_vertical = 2\n[node name="Own" type="ColorRect" parent="Boxes"]\nlayout_mode = 1\nanchors_preset = -1\nanchor_left = 0.2\nanchor_right = 0.7\noffset_bottom = 40.0\n');
  editor = spawn(godot, ['--headless', '--editor', '--path', game, 'res://level.tscn'], { stdio: 'ignore', env: { ...process.env, CAIRVIO_BAR: box, HOME: join(root, 'home') } });
  for (let i = 0; i < 1200; i++) { try { if (JSON.parse(readFileSync(join(box, 'now.json'), 'utf8')).level) return; } catch { /* not there yet */ } await wait(50); }
  throw Error('Godot didn’t open the level');
});
after(async () => { if (!here) return; editor?.kill(); await wait(300); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const saved = () => readFileSync(join(root, 'game', 'level.tscn'), 'utf8');

test('a list with a mistake in it changes nothing', { skip: !here }, async () => {
  const was = await parts();
  assert.match((await change({ do: 'copy', node: 'A', name: 'A2' }, { do: 'set', node: 'Nobody', set: { position: [1, 1] } })).wrong, /no Nobody/);
  assert.deepEqual(await parts(), was);
});

test('a change can’t bring in a file, a script or text that loads one', { skip: !here }, async () => {
  for (const set of [{ script: 'res://a.gd' }, { scene_file_path: 'res://enemy.tscn' }]) assert.ok((await change({ do: 'set', node: 'A', set })).wrong);
  assert.ok((await change({ do: 'set', node: 'Rich', set: { bbcode_enabled: true } })).wrong);
  assert.ok((await change({ do: 'add', node: '.', type: 'RichTextLabel', name: 'R', set: { text: '[img]res://a.tres[/img]', bbcode_enabled: true } })).wrong);
  for (const type of ['Node', 'HTTPRequest', 'EditorPlugin']) assert.ok((await change({ do: 'add', node: '.', type, name: 'X' })).wrong);
});

test('removing and taking back gives every part its own place again, also in a scene inside the level', { skip: !here }, async () => {
  const was = await parts();
  assert.deepEqual((await change({ do: 'remove', node: 'B' }, { do: 'remove', node: 'D' }, { do: 'remove', node: 'A' }, { do: 'remove', node: 'Enemy' }, { do: 'set', node: 'C', set: { position: [5, 5] } })).wrong, undefined);
  assert.deepEqual((await paths()).filter((p) => !p.startsWith('Boxes')), ['.', 'C', 'Rich']);
  assert.deepEqual(await ask('undo'), { done: 1 });
  assert.deepEqual(await parts(), was);
  assert.ok(was.some((p) => p.path === 'Enemy/Name'));
  assert.ok(!(await ask('save')).wrong);
  assert.match(saved(), /name="Name".*parent="Enemy"/);
});

test('it gives a sign of life each second, and tells what Godot saved itself', { skip: !here }, async () => {
  const at = join(box, 'now.json'), was = statSync(at).mtimeMs;
  await wait(1600);
  assert.ok(statSync(at).mtimeMs > was);
  await change({ do: 'set', node: 'C', set: { position: [6, 6] } }); await ask('save'); await wait(300);
  const { saved: when } = JSON.parse(readFileSync(at, 'utf8'));
  assert.ok(Math.abs(when['res://level.tscn'] * 1000 - statSync(join(root, 'game', 'level.tscn')).mtimeMs) < 2500, JSON.stringify(when));
});

test('a copy of a scene in the level keeps what the person hung in it, also once it is saved', { skip: !here }, async () => {
  await change({ do: 'copy', node: 'Enemy', name: 'Enemy2', set: { position: [9, 9] } });
  await ask('save');
  assert.match(saved(), /name="Name".*parent="Enemy2"/);
  assert.match(saved(), /name="Enemy2".*instance=/);
  assert.ok((await change({ do: 'remove', node: 'Enemy/Body' })).wrong);
});

test('a part of a screen stands where it stood after taking back', { skip: !here }, async () => {
  await ask('save');
  const was = saved();
  for (const set of [{ anchors_preset: 15 }, { size: [300, 200], position: [5, 5] }]) for (const node of ['Boxes/Free', 'Boxes/Mid', 'Boxes/Full', 'Boxes/Own']) {
    assert.equal((await change({ do: 'set', node, set })).wrong, undefined);
    assert.deepEqual(await ask('undo'), { done: 1 });
    await ask('save');
    assert.equal(saved(), was, `${node} ${JSON.stringify(set)}`);
  }
});

test('a copy has what the same list changed before it', { skip: !here }, async () => {
  await change({ do: 'set', node: 'C', set: { position: [50, 50] } }, { do: 'copy', node: 'C', name: 'C2' });
  assert.deepEqual((await parts()).find((p) => p.path === 'C2').position, [50, 50]);
  assert.match((await change({ do: 'remove', node: 'C' }, { do: 'copy', node: 'C', name: 'C3' })).wrong, /before/);
  await ask('undo');
});

test('what the agent in the chat made goes in, and the quick one can’t name files', { skip: !here }, async () => {
  const game = join(root, 'game');
  writeFileSync(join(game, 'hat.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>');
  writeFileSync(join(game, 'spin.gd'), 'extends Node2D\n'); writeFileSync(join(game, 'bad.gd'), '@tool\nextends Node2D\n'); writeFileSync(join(game, 'flat.gd'), 'extends Control\n');
  writeFileSync(join(game, 'berry.tscn'), '[gd_scene format=3]\n[node name="Berry" type="Node2D"]\n');
  await ask('take', { start: true });
  for (let i = 0; i < 200 && !(await ask('take')).done; i++) await wait(50);
  const was = await parts(), list = [{ do: 'add', node: '.', type: 'Sprite2D', name: 'Hat', set: { texture: 'res://hat.svg', script: 'res://spin.gd', position: [3, 4] } }, { do: 'add', node: '.', scene: 'res://berry.tscn', name: 'Berry1' }, { do: 'remove', node: 'A' }];
  const put = (changes, files = true) => ask('change', { level: 'res://level.tscn', words: 'a hat', changes, files });
  assert.ok((await put(list, false)).wrong);
  for (const set of [{ texture: 'res://no.png' }, { texture: 'res://spin.gd' }, { texture: 'res://../hat.svg' }, { texture: '/etc/passwd' }, { script: 'res://bad.gd' }, { script: 'res://hat.svg' }]) assert.ok((await put([{ do: 'add', node: '.', type: 'Sprite2D', name: 'X', set }])).wrong, JSON.stringify(set));
  assert.ok((await put([{ do: 'add', node: '.', scene: 'res://level.tscn', name: 'X' }])).wrong);
  assert.deepEqual(await parts(), was);
  assert.deepEqual(await put(list), { done: 3 });
  await ask('save');
  assert.match(saved(), /path="res:\/\/hat\.svg"/); assert.match(saved(), /path="res:\/\/spin\.gd"/); assert.match(saved(), /name="Berry1".*instance=/);
  assert.deepEqual(await ask('undo'), { done: 1 });
  assert.deepEqual(await parts(), was);
});

test('only the last change of the bar is taken back, and only once', { skip: !here }, async () => {
  await change({ do: 'set', node: 'A', set: { position: [1, 0] } });
  await change({ do: 'set', node: 'A', set: { position: [2, 0] } });
  assert.deepEqual(await ask('undo'), { done: 1 });
  assert.match((await ask('undo')).wrong, /leave it/);
  assert.deepEqual((await parts()).find((p) => p.path === 'A').position, [1, 0]);
});

test('saving happens by itself, keeps how the file was, and never goes over a change from outside', { skip: !here }, async () => {
  const into = join(root, 'before'), file = join(root, 'game', 'level.tscn'); mkdirSync(into, { recursive: true });
  await ask('save', { into });
  assert.deepEqual(await ask('save', { into }), { done: 0 }, 'nothing changed, so nothing is written');
  const was = saved(), n = readdirSync(into).length;
  await change({ do: 'set', node: 'C', set: { position: [77, 7] } });
  assert.deepEqual(await ask('save', { into, all: true }), { done: 1 });
  assert.match(saved(), /77, 7/);
  const kept = readdirSync(into).sort();
  assert.equal(kept.length, n + 1);
  assert.equal(readFileSync(join(into, kept.at(-1)), 'utf8'), was);
  assert.deepEqual(await ask('undo'), { done: 1 });
  assert.deepEqual(await ask('save', { into }), { done: 1 });
  assert.equal(saved(), was);
  await change({ do: 'set', node: 'C', set: { position: [1, 2] } }); await ask('save', { into }); await ask('undo');
  await change({ do: 'set', node: 'C', set: { position: [3, 4] } });
  assert.deepEqual(await ask('save', { into }), { done: 1 }, 'another change after taking back');
  writeFileSync(file, `${was}\n; from outside\n`);
  await change({ do: 'set', node: 'C', set: { position: [78, 7] } });
  assert.equal((await ask('save', { into, all: true })).beside, 'res://level.tscn');
  assert.match(saved(), /from outside/);
  assert.deepEqual(await ask('save', { into, sure: 'res://level.tscn' }), { done: 1 });
  assert.match(saved(), /78, 7/);
});

test('a style that Godot saves along with the level isn’t written over a change from outside either', { skip: !here }, async () => {
  const into = join(root, 'styles'), file = join(root, 'game', 'look', 'style.tres'); mkdirSync(into, { recursive: true });
  const all = () => readdirSync(into).filter((f) => f.endsWith('look__style.tres')).sort();
  assert.ok(!(await ask('save', { into, all: true, sure: 'res://level.tscn' })).wrong);
  writeFileSync(join(box, 'style.json'), '7'); await wait(400);
  const was = readFileSync(file, 'utf8');
  await change({ do: 'set', node: 'C', set: { position: [21, 7] } });
  assert.deepEqual(await ask('save', { into }), { done: 1 });
  assert.match(readFileSync(file, 'utf8'), /content_margin_left = 7/);
  assert.equal(readFileSync(join(into, all().at(-1)), 'utf8'), was);
  // Godot writes it itself, and that is no change from outside, also when they go on with it
  writeFileSync(join(box, 'style.json'), '8 save'); await wait(400);
  writeFileSync(join(box, 'style.json'), '8.5'); await wait(400);
  await change({ do: 'set', node: 'C', set: { position: [22, 7] } });
  assert.deepEqual(await ask('save', { into }), { done: 1 });
  writeFileSync(join(box, 'style.json'), '9'); await wait(400);
  writeFileSync(file, was.replace('= 1.0', '= 5.0'));
  await change({ do: 'set', node: 'C', set: { position: [23, 7] } });
  assert.equal((await ask('save', { into })).beside, 'res://look/style.tres');
  assert.match(readFileSync(file, 'utf8'), /= 5/); assert.doesNotMatch(saved(), /23, 7/);
  assert.deepEqual(await ask('save', { into, sure: 'res://look/style.tres' }), { done: 1 });
  assert.match(readFileSync(file, 'utf8'), /= 9/); assert.match(readFileSync(join(into, all().at(-1)), 'utf8'), /= 5/);
});

test('a part inside such a file counts too', { skip: !here }, async () => {
  const into = join(root, 'fades'), file = join(root, 'game', 'look', 'fade.tres'), was = readFileSync(file, 'utf8'); mkdirSync(into, { recursive: true });
  writeFileSync(join(box, 'style.json'), 'fade'); await wait(400);
  writeFileSync(file, was.replace('0, 0, 0.5, 1', '0, 1, 0.5, 1'));
  await change({ do: 'set', node: 'C', set: { position: [24, 7] } });
  const no = await ask('save', { into }); assert.equal(no.beside, 'res://look/fade.tres', JSON.stringify([no, was, readFileSync(file, 'utf8')]));
  assert.deepEqual(await ask('save', { into, sure: 'res://look/fade.tres' }), { done: 1 });
  assert.match(readFileSync(file, 'utf8'), /1, 0, 0, 1/);
  assert.ok(readdirSync(into).some((f) => f.endsWith('look__fade.tres')));
});

test('with two files changed outside each yes stays, and one that is thrown away stops nothing', { skip: !here }, async () => {
  const into = join(root, 'both'), look = join(root, 'game', 'look'); mkdirSync(into, { recursive: true });
  writeFileSync(join(box, 'style.json'), '12'); await wait(300); writeFileSync(join(box, 'style.json'), 'fade'); await wait(300);
  for (const f of ['style.tres', 'fade.tres']) writeFileSync(join(look, f), `${readFileSync(join(look, f), 'utf8')}metadata/x = 1\n`);
  await change({ do: 'set', node: 'C', set: { position: [25, 7] } });
  const first = (await ask('save', { into })).beside, second = (await ask('save', { into, sure: first })).beside;
  assert.deepEqual([first, second].sort(), ['res://look/fade.tres', 'res://look/style.tres']);
  assert.deepEqual(await ask('save', { into, sure: second }), { done: 1 });
  rmSync(join(look, 'fade.tres')); await ask('take', { start: true }); await wait(1500);
  await change({ do: 'set', node: 'C', set: { position: [26, 7] } });
  assert.deepEqual(await ask('save', { into }), { done: 1 });
});

test('another open level is saved too once they come back', { skip: !here }, async () => {
  const into = join(root, 'two'); mkdirSync(into, { recursive: true });
  writeFileSync(join(box, 'style.json'), 'open res://enemy.tscn'); await wait(1500);
  assert.ok(!(await ask('change', { level: 'res://enemy.tscn', words: 'test', changes: [{ do: 'set', node: 'Body', set: { position: [31, 7] } }] })).wrong);
  writeFileSync(join(box, 'style.json'), 'open res://level.tscn'); await wait(1500);
  assert.deepEqual(await ask('save', { into, all: true }), { done: 1 });
  assert.match(readFileSync(join(root, 'game', 'enemy.tscn'), 'utf8'), /31, 7/);
});

test('it tells that a change was taken back with Ctrl+Z, and that it came again', { skip: !here }, async () => {
  const undone = async () => { await wait(300); return JSON.parse(readFileSync(join(box, 'now.json'), 'utf8')).undone; };
  const put = (id, x, words = 'roofs') => ask('change', { level: 'res://level.tscn', words, id, changes: [{ do: 'set', node: 'C', set: { position: [x, 3] } }] });
  const hand = (what) => writeFileSync(join(box, 'style.json'), what);
  await put('one', 41); await put('two', 42);
  assert.deepEqual(await undone(), []);
  hand('undo'); assert.deepEqual(await undone(), ['two']);
  hand('undo'); assert.deepEqual(await undone(), ['one', 'two']);
  hand('redo'); assert.deepEqual(await undone(), ['two']);
  // asked again with the same words is a new change, and no redo of the old one
  await put('three', 43);
  assert.deepEqual(await undone(), ['two']);
  await ask('undo'); assert.deepEqual(await undone(), ['two', 'three']);
});
