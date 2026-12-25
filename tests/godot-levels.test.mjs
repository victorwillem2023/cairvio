// The speed of a Godot game over its versions, and rough 3D levels (templates/plugins/godot/skills/pace and rough).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { broken, sum, table, worse } from '../templates/plugins/godot/skills/pace/pace.mjs';
import { told } from '../templates/plugins/godot/skills/rough/rough.mjs';
import { game, NONE, run, scene } from './godot-game.mjs';

test('only a version that is clearly slower is named', () => {
  assert.deepEqual(sum([[[1000, 9000], [2000]], [[1500, 3000], [2500, 7]]]), { frames: 3, middle: 2, slowest: 2 }, 'each frame at its shortest, and only frames that all have');
  const was = { middle: 1, slowest: 4, calls: 100, triangles: 1000 };
  assert.deepEqual(worse(was, { middle: 1.1, slowest: 3, calls: 140, triangles: 40_000 }), []);
  assert.deepEqual(worse({ middle: 0.1, slowest: 0.2 }, { middle: 0.2, slowest: 0.3 }), [], 'too little to matter');
  assert.deepEqual(worse(was, { middle: 2, slowest: 4, calls: 300, triangles: 1000 }), ['an ordinary frame 2.00 ms, 2.0 times as long', '300 draw calls, 3.0 times as many']);
  assert.ok(broken(['ERROR: Failed to load script "res://main.gd" with error "Parse error".']) && !broken(['ERROR: Condition "x" is true.']));
  assert.match(table([{ name: 'v1', middle: 1, slowest: 2 }, { name: 'now', middle: 1, slowest: 4 }]), /v1 +1\.00 ms +2\.00 ms +█{14}\nnow +1\.00 ms +4\.00 ms +█{28}$/);
});

test('the version in which a game got slow is found', { ...NONE, timeout: 170_000 }, t => {
  const main = times => `extends Node\nvar x := 0.0\nfunc _process(_d: float) -> void:\n\tfor i in ${times}: x += sin(i)\n`;
  const root = game(t, { 'main.tscn': scene('Node'), 'main.gd': main(10), 'play.gd': 'extends RefCounted\n' }), git = (...a) => assert.equal(spawnSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: root }).status, 0, a.join(' '));
  assert.match(run('pace/pace.mjs', root).stderr, /There is no route yet/);
  assert.match(run('pace/pace.mjs', root, '--route', 'wait:1 turn:a=1').stderr, /turns no numbers/);
  assert.equal(run('pace/pace.mjs', root, '--route', 'wait:1').status, 0);
  git('init', '-q'); writeFileSync(join(root, '.gitignore'), '.godot\n');
  // the oldest version misses a part, and takes no time because of that
  writeFileSync(join(root, 'main.gd'), 'extends Node\nconst GONE := preload("res://gone.gd")\n');
  git('add', '-A'); git('commit', '-qm', 'none'); git('tag', 'v0');
  writeFileSync(join(root, 'main.gd'), main(10));
  git('add', '-A'); git('commit', '-qm', 'one'); git('tag', 'v1');
  writeFileSync(join(root, 'main.gd'), main(60_000)); git('commit', '-qam', 'two'); git('tag', 'v2');
  const r = run('pace/pace.mjs', root, '--quick');
  assert.equal(r.status, 1, r.said);
  assert.match(r.stdout, /v2 is slower than v1: an ordinary frame/);
  assert.match(r.stdout, /Not measured:\n {2}v0: A part of the game can't be loaded/);
  assert.doesNotMatch(r.stdout, /now is slower|v1 is slower/);
  assert.match(run('pace/pace.mjs', root, 'v9', '--quick').stdout, /git knows no version "v9"/);
});

test('what was found in a rough level is said in words', () => {
  const found = more => told({ start: true, exit: true, hollow: [], places: [], trapped: [], ...more });
  assert.deepEqual(found({ places: [{ name: 'exit', at: [1, 0, 2], floor: true, reached: true, jumps: [] }] }), { wrong: [], good: ['exit can be reached on foot.'] });
  const { wrong } = found({ start: false, hollow: ['Wall'], places: [{ name: 'key', at: [1, 0, 2], floor: true, reached: false, jumps: [] }, { name: 'cup', at: [0, 9, 0], floor: false }], trapped: [{ at: [3, -4, 0], metres: 9 }] });
  for (const why of [/no point named start/, /through Wall\. Switch on use_collision/, /key \(1, 0, 2\) can’t be reached/, /cup \(0, 9, 0\) has no floor/, /around 3, -4, 0 \(9 square metres\)/]) assert.ok(wrong.some(w => why.test(w)), String(why));
});

const box = (name, at, size, more = '') => `[node name="${name}" type="CSGBox3D" parent="Rough"]\ntransform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ${at})\nsize = Vector3(${size})\n${more}`, mark = (name, at) => `[node name="${name}" type="Marker3D" parent="."]\ntransform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ${at})\n`;
/** Two floors with a gap of 2 metres, a wall with a door on the first one, and a pit nobody climbs out of. */
const level = (door = 1, solid = true) => `[gd_scene format=3]\n[node name="L" type="Node3D"]\n[node name="Rough" type="CSGCombiner3D" parent="."]\nuse_collision = ${solid}\n${box('A', '0, -0.5, 0', '10, 1, 6')}${box('Wall', '0, 1.5, 0', '0.4, 3, 6')}${box('Door', '0, 1.05, 0', `1, 2.1, ${door}`, 'operation = 2\n')}${box('B', '9, -0.5, 0', '4, 1, 6')}${box('Pit', '3, -4.5, 5', '4, 1, 4')}${mark('start', '-4, 0, 0')}${mark('exit', '10, 0, 0')}${mark('key', '3, 0, 0')}`;
test('a rough level is walked through, and goes to Blender and back at its real size', { ...NONE, timeout: 170_000 }, t => {
  const root = game(t, { 'one.tscn': level(), 'narrow.tscn': level(0.5), 'open.tscn': level(1, false) }), check = (...a) => run('rough/rough.mjs', 'check', root, ...a);
  const one = check('one.tscn');
  assert.equal(one.status, 1, one.said);
  assert.match(one.stdout, /exit can be reached with 1 jump/);
  assert.match(one.stdout, /key can be reached on foot/);
  assert.match(one.stdout, /can get into the place around [^]*never to the exit/);
  const short = check('one.tscn', '--far', '1');
  assert.match(short.stdout, /exit \(10, 0, 0\) can’t be reached/);
  assert.match(check('narrow.tscn').stdout, /key \(3, 0, 0\) can’t be reached/);
  assert.match(check('open.tscn').stdout, /falls or walks through Rough/);
  // a player who is in the level already, a sea without a floor, a tree that is no place, and a wall across a level so large that the squares are too
  writeFileSync(join(root, 'full.tscn'), level().replace('[node name="L"', '[sub_resource type="CapsuleShape3D" id="c"]\n[sub_resource type="BoxMesh" id="m"]\n[node name="L"') + '[node name="Player" type="CharacterBody3D" parent="."]\ntransform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, -4, 1, 0)\n[node name="S" type="CollisionShape3D" parent="Player"]\nshape = SubResource("c")\n[node name="Hand" type="Marker3D" parent="Player"]\n[node name="PlaceholderTree" type="Node3D" parent="."]\n[node name="Sea" type="MeshInstance3D" parent="."]\ntransform = Transform3D(400, 0, 0, 0, 0.1, 0, 0, 0, 400, 0, -9, 0)\nmesh = SubResource("m")\n');
  const full = check('full.tscn').stdout;
  assert.match(full, /exit can be reached with 1 jump[^]*through Sea\. /);
  assert.doesNotMatch(full, /Player|Hand|Placeholder|so large/);
  writeFileSync(join(root, 'wide.tscn'), `[gd_scene format=3]\n[node name="L" type="Node3D"]\n[node name="Rough" type="CSGCombiner3D" parent="."]\nuse_collision = true\n${box('A', '0, -0.5, 0', '400, 1, 400')}${box('Wall', '0, 2.5, 0', '0.2, 5, 400')}${mark('start', '-9, 0, 0')}${mark('exit', '9, 0, 0')}`);
  assert.match(check('wide.tscn').stdout, /exit \(9, 0, 0\) can’t be reached/);
  const out = join(root, 'back.glb'), made = run('rough/rough.mjs', 'blender', root, 'one.tscn', out);
  assert.equal(made.status, 0, made.said);
  const all = readFileSync(out), json = JSON.parse(all.subarray(20, 20 + all.readUInt32LE(12)).toString('utf8'));
  assert.ok(json.nodes.some(n => /^Rough-col\d*$/.test(n.name)) && json.nodes.some(n => n.name === 'start'));
  const back = check('back.glb');
  assert.match(back.stdout, /exit can be reached with 1 jump/);
  assert.equal(/m by[^,]*/.exec(back.stdout)[0], /m by[^,]*/.exec(one.stdout)[0]);
  assert.match(run('rough/rough.mjs', 'blender', root, 'one.tscn', out).stderr, /there already/);
  assert.match(check('one.tscn', '--wide', '0').stderr, /--wide is a number/);
  assert.ok(existsSync(join(root, 'one.tscn')));
});
