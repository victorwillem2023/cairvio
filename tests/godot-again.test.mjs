// The same moments of a Godot game again: what counts as different, what as chance, and that Godot really plays them the same.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compare, dotsOf, numbers, pngOf } from '../templates/plugins/godot/skills/godot/again.mjs';
import { godot } from '../templates/plugins/godot/skills/godot/play.mjs';

const root = mkdtempSync(join(tmpdir(), 'cairvio again '));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
/** A grey picture with squares in it: [x, y, wide, brightness]. */
const drawn = (...squares) => {
  const width = 320, height = 160, dots = new Uint8Array(width * height * 3).fill(50);
  for (const [x, y, wide, light] of squares) for (let b = y; b < y + wide; b++) dots.fill(light, (b * width + x) * 3, (b * width + x + wide) * 3);
  return { width, height, dots };
};

test('a picture comes back as it was written', () => {
  const picture = drawn([10, 20, 30, 200]);
  assert.deepEqual(dotsOf(pngOf(picture)), picture);
  assert.throws(() => dotsOf(Buffer.from('no picture at all')), /no PNG/);
});

test('it names what moved, and nothing when all is the same', () => {
  const before = drawn([10, 20, 30, 200]), same = [[before, before]];
  assert.equal(compare(before, drawn([10, 20, 30, 200]), same).changed, 0);
  assert.equal(compare(before, drawn([10, 20, 30, 204]), same).changed, 0, 'a hair lighter is no change');
  const moved = compare(before, drawn([20, 20, 30, 200]), same);
  assert.equal(moved.changed, 600);
  assert.deepEqual(moved.where, [10 / 320, 20 / 160, 50 / 320, 50 / 160]);
  assert.match(compare(before, { ...before, width: 160, height: 320 }, same).size, /160x320 instead of 320x160/);
});

test('what goes by chance is left out and counted, and a change beside it is still found', () => {
  const spark = x => [x, 40, 4, 255], a = drawn(spark(40)), b = drawn(spark(50)), now = drawn(spark(60));
  const chance = compare(a, now, [[a, b]]);
  assert.equal(chance.changed, 0);
  assert.ok(chance.chance > 0 && chance.chance < 0.3);
  assert.equal(compare(a, drawn(spark(60), [200, 100, 10, 255]), [[a, b]]).changed, 100);
  // new sparks after the change: seen when the game now is played twice
  const quiet = drawn(), one = drawn(spark(40)), two = drawn(spark(50));
  assert.ok(compare(quiet, one, [[quiet, quiet]]).changed);
  assert.equal(compare(quiet, one, [[quiet, quiet], [one, two]]).changed, 0);
});

test('numbers that change are named, those that go by chance are not', () => {
  const was = { metres: 5, luck: 1, old: true }, r = numbers(was, { metres: 6, luck: 9, fuel: 3 }, [[was, { ...was, luck: 2 }]]);
  assert.deepEqual(r, { changed: ['metres 5 is now 6', 'old true is now gone', 'fuel was not there is now 3'], byChance: ['luck'] });
});

let there = true;
try { godot(); } catch { there = false; }
const screen = process.platform !== 'linux' || process.env.DISPLAY || spawnSync('which', ['xvfb-run']).status === 0;
test('Godot plays the same moments again, and only what was changed shows', { skip: !there || !screen ? 'Godot or a screen is not here' : false }, () => {
  const lay = speed => writeFileSync(join(root, 'main.gd'), `extends Node2D
var x := 100.0
func _process(delta: float) -> void:
	if Input.is_physical_key_pressed(KEY_RIGHT): x += ${speed} * delta
	queue_redraw()
func _draw() -> void:
	draw_rect(Rect2(x, 300, 60, 60), Color.ORANGE)
	draw_circle(Vector2(900 + randf() * 200, 100), 5, Color.WHITE)
`);
  lay('200.0');
  writeFileSync(join(root, 'project.godot'), 'config_version=5\n[application]\nrun/main_scene="res://main.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n');
  writeFileSync(join(root, 'main.tscn'), '[gd_scene load_steps=2 format=3]\n[ext_resource type="Script" path="res://main.gd" id="1"]\n[node name="Main" type="Node2D"]\nscript = ExtResource("1")\n');
  writeFileSync(join(root, 'play.gd'), 'extends RefCounted\nfunc state(g: Node) -> Dictionary: return { "x": roundi(g.x) }\n');
  const tool = fileURLToPath(new URL('../templates/plugins/godot/skills/godot/again.mjs', import.meta.url));
  const run = (...args) => { const r = spawnSync(process.execPath, [tool, args[0], root, ...args.slice(1)], { encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
  assert.match(run('keep', 'Right:1', '--size', '640x360'), /Kept 2 moments/);
  assert.match(run('check'), /All 2 moments are the same/);
  lay('260.0');
  const said = run('check');
  assert.match(said, /After the start: the same/);
  assert.match(said, /After Right for 1 s: .* looks different, .*x 300 is now 360/);
  assert.equal(dotsOf(readFileSync(join(root, '.godot/again/moment/different/02.png'))).width, 640);
});
