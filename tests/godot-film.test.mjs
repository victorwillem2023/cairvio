// Effects and materials for Godot: what may be in one, how it leaves a game and comes into another, and that Godot really shows it.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { keepPart, newsFor, readPart, shelfOf, takePart } from '../src/parts.mjs';
import { copyOut, wrongIn, wrongWith } from '../templates/plugins/godot/skills/godot/data.mjs';
import { film } from '../templates/plugins/godot/skills/godot/film.mjs';
import { godot } from '../templates/plugins/godot/skills/godot/play.mjs';

const root = mkdtempSync(join(tmpdir(), 'cairvio film '));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
let n = 0;
const lay = files => { const dir = join(root, String(n++)); mkdirSync(dir); for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), typeof t === 'string' || Buffer.isBuffer(t) ? t : JSON.stringify(t)); } return dir; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const SCENE = (path = 'dot.png', more = '') => `[gd_scene load_steps=2 format=3]

[ext_resource type="Texture2D" path="${path}" id="1_a"]

[node name="Stars" type="Node2D"]

[node name="Dots" type="CPUParticles2D" parent="."]
amount = 40
texture = ExtResource("1_a")
emission_shape = 1
emission_sphere_radius = 30.0
gravity = Vector2(0, -60)
scale_amount_min = 4.0
scale_amount_max = 8.0
color = Color(1, 0.85, 0.3, 1)
${more}`;
const about = (more = {}) => ({ name: 'stars', kind: 'effect', main: 'stars.tscn', title: 'Stars', description: 'Small stars that rise.', version: '1.0.0', license: 'CC0', files: [{ path: 'stars.tscn' }, { path: 'dot.png' }], ...more });
const effect = (more, scene = SCENE()) => lay({ 'part.json': about(more), 'stars.tscn': scene, 'dot.png': PNG });
const FILES = ['stars.tscn', 'dot.png'];

test('an effect that holds only what is seen can be kept', () => {
  const home = lay({}), p = effect();
  writeFileSync(join(p, 'example.html'), '<p>a drawing');
  keepPart(home, p);
  const [kept] = shelfOf(home);
  assert.deepEqual([kept.kind, kept.main, kept.picture], ['effect', 'stars.tscn', undefined], 'a drawing beside it is not shown as if it were the effect');
  assert.throws(() => readPart(effect({ main: 'dot.png' })), /"main" has to name the scene/);
  assert.throws(() => readPart(effect({ kind: 'material' })), /"main" has to name the material/);
});

test('nothing that runs, or that reaches outside the copy, comes along', () => {
  for (const [why, more] of [
    ['a script', 'script = ExtResource("1_a")'], ['a script', '[sub_resource type="GDScript" id="g"]'], ['calls code', '[connection signal="finished" from="." to="." method="queue_free"]'],
    ['calls code', 'tracks/0/type = "method"'], ['whole address', 'texture = Resource("x.png")'], ['whole address', 'a = "res://b.png"'], ['letters written as numbers', '"scr\\u0069pt" = 1'],
    ['an HTTPRequest', '[node name="a" type="HTTPRequest" parent="."]'], ['an? Window', '[node name="a" type="Window" parent="."]'], ['can’t be read', '[ node name="a" type="Node2D"]'], ['can’t be read', '[;x\nnode name="a" type="Window"]'],
    ['an? Window', '[node name="a\\" type=\\"Node2D" type="Window"]'], ['can’t be read', '[node name="a" type="Node2D" type="HTTPRequest"]'],
    ['a script', '"scr\\ipt" = 1'], ['a script', '[sub_resource type="GDScr\\ipt" id="g"]'], ['can’t be read', 'scr ipt = 1'], ['can’t be read', '[ connection signal="ready" from="." to="." method="free"]'], ['calls code', 'tracks/0/type = &"method"'], ['calls code', '"tracks/0/t\\ype" = "method"'],
    ['PackedScene', '[sub_resource type="PackedScene" id="p"]'], ['can’t be read', '[node name="B" parent="." instance=SubResource("p")]'], ['can’t be read', '[ext_resource type="Texture2D" path="dot.png" path="../x.tres" id="2"]'],
    ['dots at once', '"amount" = 9000000'], ['while', 'code = "a; //\\nvoid fragment(){ while(true){} }"'], ['while', 'code = "void fragment(){ for(;;){} }"'], ['not in the copy', '[ext_resource type="Texture2D" path="../x.png" id="2"]'], ['not in the copy', '[ext_resource type="Texture2D" path="/etc/x.png" id="2"]'],
    ['while, do', 'code = "void fragment() { while (true) {} }"'], ['takes in another file', 'code = "\n#include \\"x\\"\n"'], ['dots at once', 'amount = 9000000'],
  ]) assert.match(wrongIn('stars.tscn', SCENE('dot.png', `${more}\n`), FILES) ?? 'nothing', new RegExp(why.replace('an HTTP', 'a HTTP')), more);
  assert.equal(wrongIn('stars.tscn', SCENE(), FILES), null);
  for (const more of ['[node name="L" type="OmniLight3D" parent="A/B" index="0" parent_id_path=PackedInt32Array(817038221, 254592216) unique_id=12]', '; a note\nx/0/y = {\n"a": [1, -2.5e-05, inf],\n&"b": Array[Color]([Color(1, 0, 0, 1)])\n}', 'tracks/0/type = "value"', '[editable path="A"]', 'code = "// while we wait\\nvoid fragment() { for (int i = 0; i < 3; i++) {} }"', 'metadata/x = "A \\"word\\""'])
    assert.equal(wrongIn('stars.tscn', SCENE('dot.png', `${more}\n`), FILES), null, more);
  assert.equal(wrongIn('stars.tscn', SCENE().replaceAll('\n', '\r\n'), FILES), null, 'also with the line ends of Windows');
  assert.match(wrongIn('a.gdshader', '#include "res://x.gdshaderinc"\n', ['a.gdshader']), /not in the copy/);
  assert.equal(wrongIn('a.gdshader', '#include "x.gdshaderinc"\n// while we wait\n', ['a.gdshader', 'x.gdshaderinc']), null);
  assert.match(wrongWith(lay({ 'stars.tscn': SCENE(), 'a.gd': '' }), ['stars.tscn', 'a.gd'], 'stars.tscn', 'effect'), /a.gd can’t come along/);
});

const GAME = (folder = '') => ({
  [`${folder}project.godot`]: 'config_version=5\n', [`${folder}fx/stars.tscn`]: SCENE('res://art/a dot.png').replace('path=', 'uid="uid://abc" path=').replace('format=3]', 'format=3 uid="uid://def"]'), [`${folder}art/a dot.png`]: PNG,
  [`${folder}fx/sea.tres`]: '[gd_resource type="ShaderMaterial" format=3]\n\n[ext_resource type="Shader" path="res://art/sea.gdshader" id="1"]\n\n[resource]\nshader = ExtResource("1")\n', [`${folder}art/sea.gdshader`]: 'shader_type spatial;\n#include "../lib/n.gdshaderinc"\n', [`${folder}lib/n.gdshaderinc`]: 'float n() { return 1.0; }\n',
});
test('an effect leaves its game with every file it needs, and no address of that game', () => {
  const game = lay(GAME()), to = join(root, 'out');
  assert.deepEqual(copyOut(game, 'res://fx/stars.tscn', to), { main: 'stars.tscn', files: ['stars.tscn', 'a-dot.png'] });
  assert.doesNotMatch(readFileSync(join(to, 'stars.tscn'), 'utf8'), /(?:res|uid):\/\//);
  assert.equal(wrongWith(to, ['stars.tscn', 'a-dot.png'], 'stars.tscn', 'effect'), null);
  const sea = copyOut(game, 'res://fx/sea.tres', to);
  assert.deepEqual(sea.files, ['sea.tres', 'sea.gdshader', 'n.gdshaderinc']);
  assert.equal(wrongWith(to, sea.files, sea.main, 'material'), null);
  writeFileSync(join(game, 'fx/stars.tscn'), SCENE('res://fx/x.gd'));
  writeFileSync(join(game, 'fx/x.gd'), '');
  assert.throws(() => copyOut(game, 'res://fx/stars.tscn', to), /take the script off/);
  assert.throws(() => copyOut(game, 'res://../x.tscn', to), /outside the game/);
});

test('it comes into a game where Godot can find it, beside other parts of that project', () => {
  const home = lay({}), project = lay({ ...GAME('game/'), 'package.json': {} });
  keepPart(home, effect());
  keepPart(home, lay({ 'part.json': { ...about({ name: 'tool', files: [{ path: 'a.mjs' }] }), kind: 'script', main: undefined }, 'a.mjs': '1' }));
  assert.equal(takePart(home, project, 'tool').dir, 'src/parts');
  assert.throws(() => takePart(home, project, 'stars', 'src/effects'), /in the game/);
  const got = takePart(home, project, 'stars');
  assert.deepEqual([got.dir, got.mains], ['game/effects', ['game/effects/stars/stars.tscn']]);
  assert.equal(existsSync(join(project, 'game/effects/look.css')), false);
  assert.equal(takePart(home, project, 'tool').dir, 'src/parts', 'the other parts stay where they were');
  keepPart(home, effect({}, SCENE('dot.png', '\n')));
  assert.deepEqual(newsFor(home, project).map(x => x.name), ['stars']);
  assert.throws(() => takePart(home, lay({ 'package.json': {} }), 'stars'), /no Godot game/);
  const plain = lay(GAME());
  assert.equal(takePart(home, plain, 'stars').dir, 'effects');
  assert.equal(takePart(home, plain, 'tool').dir, 'src/parts', 'an effect that came first doesn’t decide where other parts go');
});

const there = (() => { try { return godot(); } catch { return ''; } })();
test('Godot films an effect and a material, and says so when nothing shows', { skip: !there && 'Godot is not here' }, async () => {
  const from = effect(), out = join(root, 'film');
  const got = await film(from, 'stars.tscn', FILES, out, { method: 'gl_compatibility' });
  assert.deepEqual([got.frames, got.columns, got.width, got.height, got.once, got.errors], [36, 6, 480, 300, false, []]);
  for (const f of ['dark.webp', 'day.webp']) assert.ok(statSync(join(out, f)).size > 5000, `${f} holds more than an even colour`);
  await film(lay({ 'm.tres': '[gd_resource type="StandardMaterial3D" format=3]\n\n[resource]\nalbedo_color = Color(0.4, 0.5, 0.6, 1)\n' }), 'm.tres', ['m.tres'], join(root, 'ball'), { method: 'gl_compatibility' });
  assert.ok(statSync(join(root, 'ball/day.webp')).size > 5000);
  await assert.rejects(film(lay({ 'a.tscn': '[gd_scene format=3]\n\n[node name="A" type="Node3D"]\n' }), 'a.tscn', ['a.tscn'], out, { method: 'gl_compatibility' }), /Nothing of this effect can be seen/);
  await assert.rejects(film(effect({}, SCENE('dot.png', 'script = 1\n')), 'stars.tscn', FILES, out), /can't be filmed: stars.tscn has a script/);
  assert.deepEqual(readdirSync(tmpdir()).filter(f => f.startsWith('cairvio-film-')), []);
});

test('taking an ordinary part into the folder with the effects keeps what is known about those', () => {
  const home = lay({}), project = lay(GAME('game/'));
  keepPart(home, effect());
  keepPart(home, lay({ 'part.json': { name: 'tool', kind: 'script', title: 'Tool', description: 'Runs.', version: '1.0.0', license: 'CC0', files: [{ path: 'tool.mjs' }] }, 'tool.mjs': '1;\n' }));
  takePart(home, project, 'stars');
  takePart(home, project, 'tool', 'game/effects');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(project, 'game/effects/parts.json'), 'utf8')).parts).sort(), ['stars', 'tool']);
});
