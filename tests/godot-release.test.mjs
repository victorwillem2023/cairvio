// What makes a Godot game ready for players (templates/plugins/godot/skills): saves, text, controls and colours.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { colourAt, compare, readPng, sheet } from '../templates/plugins/godot/skills/controls/colours.mjs';
import { canChange, inActions, inCode, onScreens } from '../templates/plugins/godot/skills/controls/controls.mjs';
import { elsewhere, lost } from '../templates/plugins/godot/skills/saves/saves.mjs';
import { screensIn, screensOf, trouble } from '../templates/plugins/godot/skills/translate/fits.mjs';
import { look, rowsOf } from '../templates/plugins/godot/skills/translate/loose.mjs';

const skills = join(import.meta.dirname, '../templates/plugins/godot/skills');
const engine = [process.env.GODOT, ...(process.env.PATH ?? '').split(delimiter).map(d => join(d, 'godot'))].find(f => f && existsSync(f)), NONE = { skip: !engine && 'there is no Godot here' };
/** A small game with these files, gone after the test. */
function game(t, files, config = '') {
  const dir = mkdtempSync(join(tmpdir(), 'godot-release-')), root = join(dir, 'game');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const all = { 'project.godot': `config_version=5\n[application]\nconfig/name="Coin Quest"\nrun/main_scene="res://main.tscn"\n${config}`, ...files };
  for (const [f, text] of Object.entries(all)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); }
  return root;
}
const run = (script, ...args) => { const r = spawnSync(process.execPath, [join(skills, script), ...args], { encoding: 'utf8', env: { ...process.env, GODOT: engine ?? '' } }); return { ...r, said: r.stdout + r.stderr }; };
const scene = (type, rest = '') => `[gd_scene format=3]\n[ext_resource type="Script" path="res://main.gd" id="1"]\n[sub_resource type="LabelSettings" id="b"]\nfont_size = 48\n[node name="Main" type="${type}"]\nscript = ExtResource("1")\n${rest}`;

test('a save lost something only when what was there is gone or different', () => {
  assert.deepEqual(lost({ coins: 3, bag: ['key'], at: { x: 0.1 } }, { coins: 3, bag: ['key', 'map'], at: { x: 0.1 + 1e-9 }, new: 1 }), []);
  assert.deepEqual(lost({ coins: 3, bag: ['key', 'map'] }, { bag: ['key'] }), [{ what: 'coins', was: 3, now: undefined }, { what: 'bag.1', was: 'map', now: undefined }]);
  assert.deepEqual(lost({ bag: ['key'] }, { bag: { key: 1 } }).map(l => l.what), ['bag']);
});

test('text that a translator can’t reach is found, and what no player reads is left alone', t => {
  const root = game(t, {
    'text.csv': 'keys,en,nl\nSTART,Start,Begin\nCOINS,%d coins,%d munten\n"A, b","Hi, you",Hoi\n',
    'menu.tscn': '[gd_scene format=3]\n[node name="M" type="Control"]\n[node name="A" type="Button" parent="."]\ntext = "START"\n[node name="B" type="Label" parent="."]\ntext = "Loose \\"here\\"\nand on"\n[node name="Logo" type="Label" parent="."]\nauto_translate_mode = 2\ntext = "COIN QUEST"\n[node name="In" type="Label" parent="Logo"]\ntext = "By me"\n[node name="N" type="Label" parent="."]\ntext = "x 12"\n',
    'hud.gd': `extends Label
# "a remark"
const FONT := ["Segoe UI"]
func _ready() -> void:
	text = "fine" ; $A.text = "One"; print("only for me here")
	$A.text = "%d coins" % 3
	$A.text = "COINS" % 3
	$A.text = tr("COINS") % 3
	$A.text = tr("GONE")
	$A.text = "START"
	if $A.text == "Not this one": pass
	_end("won", "You are home")
	var d := { "name": "Storm crow", "kind": "bird" }
	get_node("Some Node Here").show()
	$A.text = "%d m" % 4
func _end(how: String, why: String) -> void: _say(why)
func _say(big: String) -> void:
	$A.text = big
`,
    'play.gd': 'extends RefCounted\nfunc a(l): l.text = "For the tests"\n', 'screens/play.gd': 'func a(l): l.text = "A screen"\n', 'addons/x/x.gd': 'func a(l): l.text = "Of somebody else"\n',
    'talk.json': '{ "scenes": [{ "id": "one two", "says": "Good evening" }] }',
  }, '[internationalization]\nlocale/translations=PackedStringArray("res://text.en.translation", "res://text.nl.translation")\n');
  const { loose, missing, perhaps, wrong } = look(root), say = all => all.map(l => `${l.path}:${l.line} ${l.text.split('\n')[0]}`);
  assert.deepEqual(say(loose), ['hud.gd:5 fine', 'hud.gd:5 One', 'hud.gd:6 %d coins', 'hud.gd:7 COINS', 'hud.gd:12 You are home', 'menu.tscn:6 Loose "here"', 'screens/play.gd:1 A screen']);
  assert.match(loose[3].why, /tr\("\.\.\."\)/);
  assert.deepEqual(say(missing), ['hud.gd:9 GONE']);
  assert.deepEqual(say(perhaps), ['hud.gd:3 Segoe UI', 'hud.gd:13 Storm crow', 'talk.json:1 Good evening']);
  assert.deepEqual(wrong, []);
  // from a list for later on, only what is new counts
  const list = join(root, 'later.json');
  assert.equal(run('translate/loose.mjs', root, '--list', list).status, 1);
  rmSync(join(root, 'hud.gd'));
  assert.equal(run('translate/loose.mjs', root, '--later', '--list', list).status, 0);
  assert.match(run('translate/loose.mjs', root, '--list', list).stdout, /2 more stand on the list for later[^]*No new loose text/);
  writeFileSync(join(root, 'new.gd'), 'func a(l): l.text = "Brand new"\n');
  const again = run('translate/loose.mjs', root, '--list', list);
  assert.equal(again.status, 1);
  assert.match(again.stdout, /\(1\):\n {2}new\.gd:1 "Brand new"/);
});

test('mistakes in a table with translations are named', t => {
  assert.deepEqual(rowsOf('a;"b;""c""\nd";e\n\nf;g;h').map(r => r.cells), [['a', 'b;"c"\nd', 'e'], ['f', 'g', 'h']]);
  const root = game(t, {
    'text.csv': 'keys,en,nl,_note\nA,%d of %s,%d van %d,x\nB,[b]Hi[/b] {name},Hoi {naam},\nC,See,,\nC,Sea,Zee,\n',
    'de.po': 'msgid ""\nmsgstr ""\n"Language: de\\n"\n\n#, fuzzy\nmsgid "Hello"\nmsgstr "Hallo"\n\nmsgid "Bye %d"\nmsgstr "Bis "\n"bald %d"\n',
  }, '[internationalization]\nlocale/translations=PackedStringArray("res://text.en.translation", "res://de.po")\n');
  const { wrong } = look(root);
  for (const why of [/nl isn’t switched on/, /csv:2: nl fills in %d %d, and the first language %d %s/, /csv:3: nl fills in \{naam\}/, /csv:3: nl has other marks/, /csv:4: "C" has no nl/, /csv:5: "C" stands in text\.csv:4 too/, /de\.po:5: "Hello" has no de yet/]) assert.ok(wrong.some(w => why.test(w)), `${why}\n${wrong.join('\n')}`);
  assert.equal(wrong.length, 7, wrong.join('\n'));
  // the order counts for %, and not for a name; a table with numbers has no words; one word can mean two things
  const other = look(game(t, {
    'enemies.csv': 'name,hp,speed\nCrow,3,4\n', 'text.csv': 'keys,en,pt-BR\nA,%d of %s,%s de %d\nB,50% off today,50% hoje\nC,{a} and {b},{b} e {a}\n',
    'de.po': 'msgid ""\nmsgstr ""\n"Language: de\\n"\n\nmsgctxt "a"\nmsgid "Open"\nmsgstr "Offen"\n\nmsgctxt "b"\nmsgid "Open"\nmsgstr "Auf"\n',
  }, '[internationalization]\nlocale/translations=PackedStringArray("res://text.en.translation", "res://text.pt_BR.translation", "res://de.po")\n'));
  assert.deepEqual([other.tables.length, other.wrong], [2, ['text.csv:2: pt-BR fills in %s %d, and the first language %d %s. The game can stumble over that.']]);
});

test('a text that doesn’t fit is said once for the language where it starts', () => {
  const one = (language, more) => ({ language, screen: 'the start', seen: [{ node: 'A', text: 'x', cut: false, off: false, none: '', ...more }] });
  assert.deepEqual(trouble([one('en', { off: true }), one('nl', { off: true, cut: true }), one('longer', { cut: true })]).map(x => x.line), ['A "x" runs off the screen, in en', 'A "x" is cut off, in nl', 'A "x" is cut off, with longer text']);
  const two = (language, w) => ({ language, screen: 's', seen: [{ node: 'A', text: 'x', box: [0, 0, w, 20] }, { node: 'B', text: 'y', box: [70, 0, 60, 20] }] });
  assert.deepEqual(trouble([two('en', 60), two('nl', 90)]).map(x => x.line), ['A "x" lies over B, in nl']);
  assert.deepEqual(trouble([two('en', 90), two('nl', 90)]), [], 'it was put there');
});

test('only what is a screen by itself is opened, also when a newer Godot saved it', t => {
  const head = '[gd_scene format=3 uid="uid://abc"]\n', root = game(t, {
    'main.tscn': `${head}[node name="M" type="Control" unique_id=1]\n`, 'menu.tscn': `[gd_scene format=3]\n[ext_resource type="PackedScene" uid="uid://x" path="res://card.tscn" id="1"]\n[node name="M" type="Control" unique_id=155 groups=["a"]]\n`,
    'card.tscn': '[gd_scene format=3]\n[node name="C" type="PanelContainer"]\n', 'row.tscn': '[gd_scene format=3]\n[node name="C" type="HBoxContainer"]\n', 'world.tscn': '[gd_scene format=3]\n[node name="W" type="Node3D"]\n[node name="C" type="Control" parent="."]\n',
  });
  writeFileSync(join(root, 'project.godot'), 'run/main_scene="uid://abc"\n');
  assert.deepEqual(screensIn(root), ['main.tscn', 'menu.tscn', 'row.tscn']);
  assert.deepEqual(screensOf(root, { leave: 'row.tscn' }, '').map(s => s.name), ['the start', 'menu.tscn']);
  assert.throws(() => screensOf(root, { at: 'shop' }, ''), /needs func go/);
  assert.throws(() => screensOf(root, { leave: 'x.tscn' }, ''), /no x\.tscn/);
});

test('a game that saves outside its own place is not started', t => {
  const says = code => elsewhere(new Map([['a.gd', code]])).length;
  for (const code of ['var f = OS.get_environment("HOME") + "/save"', 'OS.get_system_dir(OS.SYSTEM_DIR_DOCUMENTS)', 'FileAccess.open("res://save.json", FileAccess.WRITE)', 'const PLACE := "res://save.json"\nfunc a(): FileAccess.open(PLACE, FileAccess.WRITE)', 'ConfigFile.new().save("res://a.cfg")', 'using System.IO;']) assert.ok(says(code), code);
  for (const code of ['FileAccess.open("user://save.json", FileAccess.WRITE)', 'FileAccess.open("res://levels.json", FileAccess.READ)', 'OS.get_environment("DEBUG")', '# OS.get_system_dir(1)', '@tool\nConfigFile.new().save("res://a.cfg")']) assert.equal(says(code), 0, code);
  const root = game(t, { 'main.tscn': scene('Node'), 'main.gd': 'extends Node\nfunc a(): FileAccess.open("res://s", FileAccess.WRITE)\n', 'play.gd': 'func save(\nfunc open(\nfunc saved(\n' });
  assert.match(run('saves/saves.mjs', 'check', root).stderr, /Nothing was started[^]*main\.gd:2/);
});

test('keys that are fixed in the code are found, and a game that makes its actions in code is not blamed', () => {
  const at = code => inCode(new Map([['a.gd', code]]));
  assert.deepEqual(at('func a():\n\tif Input.is_key_pressed(KEY_A): # KEY_B\n\t\tprint("KEY_C")\n\tif held(KEY_D): pass\n').fixed.map(f => f.line), [2, 4]);
  const own = at('func a(e):\n\tvar k := InputEventKey.new(); k.physical_keycode = KEY_A\n\tInputMap.action_add_event("left", k)\n\tif e.keycode == KEY_B: pass\n\tConfigFile.new().save("user://keys.cfg")\n');
  assert.deepEqual(own.fixed.map(f => f.line), [4]);
  assert.deepEqual(at('const KEY_RED := "red"\nif bag.has(KEY_RED): pass\nif Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT): pass\nif e.button_index == MOUSE_BUTTON_RIGHT: pass\n').fixed.map(f => f.line), [3, 4]);
  const can = code => canChange(new Map([['a.gd', code]]));
  assert.deepEqual([can('InputMap.action_add_event(a, k)\nFileAccess.open(x)'), can('InputMap.action_erase_events(a)\nInputMap.action_add_event(a, k)\nConfigFile.new()')], [false, true], 'making actions and saving a score is no way to choose keys');
  assert.deepEqual(at('var a = "Press Space to go"\nvar b = "Space is dark"\n').named.map(f => f.line), [1]);
  const { wrong, notes } = inActions({ jump: { key: ['Space'], mouse: [], pad: [] }, talk: { key: [], mouse: [], pad: ['button 0'] }, use: { key: [], mouse: ['Left'], pad: ['button 0'] } });
  assert.deepEqual(wrong, ['jump has no button or stick on a controller.', 'talk has no key or mouse button.']);
  assert.match(notes.join(), /talk and use share controller button 0/);
  assert.equal(onScreens([{ screen: 'a', many: 0, first: '', lost: [], never: ['x'] }, { screen: 'b', many: 2, first: '', lost: ['c'], never: [] }]).length, 3);
});

test('colours that look alike for somebody who is colour-blind are named', () => {
  const far = (a, b) => Object.values(compare([{ name: 'a', colour: a }, { name: 'b', colour: b }])[0].far).map(n => n < 0.1);
  assert.deepEqual(far([208, 48, 48], [48, 160, 48]), [false, false, true, false], 'red and green, without green');
  assert.deepEqual(far([230, 159, 0], [86, 180, 233]), [false, false, false, false], 'orange and blue');
  assert.deepEqual(far([0, 158, 115], [213, 94, 0]), [false, false, false, false], 'a green and a red that were chosen for this');
  const rgb = Buffer.alloc(8 * 8 * 3, 200), all = sheet({ w: 8, h: 8, rgb });
  assert.deepEqual([all.w, all.h, colourAt(all, 0.9, 0.9).every(v => Math.abs(v - 200) < 3)], [16, 16, true], 'grey stays grey');
});

const COIN = { 'main.tscn': scene('Node'), 'play.gd': `extends RefCounted
func save(g: Node, moment: String) -> void:
	g.coins = 120 if moment == "late" else 3
	g.keep()
func open(g: Node) -> void: g.back()
func saved(g: Node) -> Dictionary: return { "coins": g.coins, "best": INF }
` };
const coin = (read, broken = 'return') => `extends Node
var coins := 0
func keep() -> void: FileAccess.open("user://save.json", FileAccess.WRITE).store_string(JSON.stringify({ "coins": coins }))
func back() -> void:
	var s = JSON.parse_string(FileAccess.get_file_as_string("user://save.json"))
	if not s is Dictionary:
		${broken}
	coins = ${read}
`;
test('a save of an older version is opened by the game of today, and what a player loses is named', { ...NONE, timeout: 170_000 }, t => {
  const root = game(t, { ...COIN, 'main.gd': coin('s["coins"]') }), kept = join(root, '../kept'), check = () => run('saves/saves.mjs', 'check', root, '--in', kept);
  assert.match(check().stderr, /No saves are kept yet/);
  const made = run('saves/saves.mjs', 'keep', root, '--as', '1.0', '--moments', 'start,late', '--in', kept);
  assert.equal(made.status, 0, made.said);
  assert.deepEqual(JSON.parse(readFileSync(join(kept, '1.0-late/what.json'), 'utf8')).saved, { coins: 120, best: null });
  assert.match(run('saves/saves.mjs', 'keep', root, '--as', '1.0', '--in', kept).stderr, /never changes/);
  const good = check();
  assert.equal(good.status, 0, good.said);
  // another name for the coins, and no way back from the old one
  writeFileSync(join(root, 'main.gd'), coin('s.get("money", 0)', 'return keep()'));
  const bad = check();
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /1\.0-late: a player loses something\.\n {2}- coins was 120 and is now 0/);
  assert.match(bad.stdout, /cut off halfway[^]*save\.json was written over/);
  assert.match(run('saves/saves.mjs', 'changed', root, '--in', kept, '--save', '1.0-late', '--what', 'coins', '--why', 'Money is new').stdout, /was 120 and is 0, because: Money is new/);
  assert.match(check().stdout, /1\.0-late: everything is there, apart from coins, as meant/);
  // the name of the game decides where its saves stand
  writeFileSync(join(root, 'project.godot'), readFileSync(join(root, 'project.godot'), 'utf8').replace('Coin Quest', 'Coin Quest Deluxe'));
  assert.match(check().stdout, /players of 1\.0 have their saves in godot\/app_userdata\/Coin Quest, and the game now looks in godot\/app_userdata\/Coin Quest Deluxe/);
});

test('Godot says which text doesn’t fit, and where a controller gets stuck', { ...NONE, timeout: 170_000 }, t => {
  const button = (name, y, more = '') => `[node name="${name}" type="Button" parent="."]\noffset_top = ${y}.0\noffset_right = 60.0\noffset_bottom = ${y + 30}.0\ntext = "${name}"\n${more}`;
  const root = game(t, {
    'text.csv': 'keys,en,nl\nStart,Start,Beginnen met spelen\nKeys,Keys,Toets\nQuit,Quit,Stop\n',
    'main.tscn': scene('Control', '[node name="Big" type="Label" parent="."]\nclip_text = true\noffset_left = 200.0\noffset_right = 280.0\noffset_bottom = 60.0\nlabel_settings = SubResource("b")\ntext = "Quit"\n' + button('Start', 0, 'clip_text = true\n') + button('Keys', 50, 'focus_neighbor_bottom = NodePath("../Start")\n') + button('Quit', 100, 'focus_neighbor_top = NodePath("../Quit")\n')),
    'main.gd': 'extends Control\nfunc _enter_tree() -> void:\n\tInputMap.add_action("jump")\n\tvar k := InputEventKey.new()\n\tk.physical_keycode = KEY_SPACE\n\tInputMap.action_add_event("jump", k)\n',
  }, '[internationalization]\nlocale/translations=PackedStringArray("res://text.en.translation", "res://text.nl.translation")\n');
  assert.deepEqual(screensIn(root), ['main.tscn']);
  const fits = run('translate/fits.mjs', root), controls = run('controls/controls.mjs', root);
  assert.equal(fits.status, 1, fits.said);
  assert.match(fits.stdout, /Start "Beginnen met spelen" is cut off, in nl/);
  assert.match(fits.stdout, /Big "\w+" is cut off/);
  assert.doesNotMatch(fits.stdout, /Keys "/);
  assert.equal(controls.status, 1, controls.said);
  for (const why of [/jump has no button or stick/, /nothing is selected when it opens/, /can't get to Quit "Quit"/, /can’t choose any/]) assert.match(controls.stdout, why);
});

test('a picture of Godot is read as it is', { ...NONE, timeout: 60_000 }, t => {
  const root = game(t, { 'draw.gd': 'extends SceneTree\nfunc _initialize():\n\tvar i := Image.create(9, 5, false, Image.FORMAT_RGBA8)\n\tfor x in 9:\n\t\tfor y in 5: i.set_pixel(x, y, Color8(x * 20, y * 40, x * y * 5))\n\ti.save_png("res://a.png")\n\tquit()\n' });
  spawnSync(engine, ['--headless', '--path', root, '--script', join(root, 'draw.gd')]);
  const { w, h, rgb } = readPng(join(root, 'a.png'));
  assert.deepEqual([w, h, [...rgb.subarray((3 * 9 + 7) * 3, (3 * 9 + 8) * 3)]], [9, 5, [140, 120, 105]]);
});
