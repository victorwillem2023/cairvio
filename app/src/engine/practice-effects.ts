import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { keepPart } from '../../../src/parts.mjs';

const DOT = `[sub_resource type="Gradient" id="g"]
colors = PackedColorArray(1, 1, 1, 1, 1, 1, 1, 0)

[sub_resource type="GradientTexture2D" id="dot"]
gradient = SubResource("g")
fill = 1
fill_from = Vector2(0.5, 0.5)
fill_to = Vector2(0.5, 0)
`;
interface Layer { name: string; from: string; to: string; size: number; speed: number; spread: number; amount: number; /** Adds light, as fire does. */ bright?: boolean }
const parts = (l: Layer, i: number) => `[sub_resource type="Gradient" id="g${i}"]
colors = PackedColorArray(${l.from}, ${l.to})

[sub_resource type="GradientTexture1D" id="r${i}"]
gradient = SubResource("g${i}")

[sub_resource type="ParticleProcessMaterial" id="p${i}"]
direction = Vector3(0, 1, 0)
spread = ${l.spread}.0
initial_velocity_min = ${l.speed * 0.6}
initial_velocity_max = ${l.speed}
gravity = Vector3(0, 0.2, 0)
color_ramp = SubResource("r${i}")

[sub_resource type="StandardMaterial3D" id="m${i}"]
transparency = 1
${l.bright ? 'blend_mode = 1\n' : ''}shading_mode = 0
vertex_color_use_as_albedo = true
albedo_texture = SubResource("dot")
billboard_mode = 3

[sub_resource type="QuadMesh" id="q${i}"]
material = SubResource("m${i}")
size = Vector2(${l.size}, ${l.size})
`;
const node = (l: Layer, i: number) => `[node name="${l.name}" type="GPUParticles3D" parent="."]
amount = ${l.amount}
lifetime = 1.4
process_material = SubResource("p${i}")
draw_pass_1 = SubResource("q${i}")
`;
const scene = (light: string, layers: Layer[]) => ['[gd_scene format=3]\n', DOT, ...layers.map(parts), '[node name="Effect" type="Node3D"]\n', ...layers.map(node), `[node name="Light" type="OmniLight3D" parent="."]\ntransform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0.4, 0)\nlight_color = Color(${light})\nlight_energy = 2.5\n`].join('\n');

const ONES = {
  'lantern-fire': { kind: 'effect', title: 'Lantern fire', description: 'A small warm fire with sparks and a little smoke.', main: 'fire.tscn', text: scene('1, 0.6, 0.3, 1', [
    { name: 'Smoke', from: '0.45, 0.5, 0.65, 0.16', to: '0.3, 0.3, 0.4, 0', size: 0.5, speed: 1.3, spread: 14, amount: 30 }, { name: 'Flame', from: '1, 0.7, 0.25, 0.6', to: '1, 0.2, 0.05, 0', size: 0.42, speed: 0.8, spread: 8, amount: 40, bright: true }, { name: 'Sparks', from: '1, 0.85, 0.5, 1', to: '1, 0.3, 0.05, 0', size: 0.06, speed: 1.7, spread: 24, amount: 40, bright: true }]) },
  'spirit-flame': { kind: 'effect', title: 'Spirit flame', description: 'Green flames with small stars and a little smoke.', main: 'flame.tscn', text: scene('0.4, 1, 0.6, 1', [
    { name: 'Smoke', from: '0.4, 0.6, 0.55, 0.14', to: '0.2, 0.4, 0.4, 0', size: 0.55, speed: 1.2, spread: 18, amount: 24 }, { name: 'Flame', from: '0.45, 1, 0.55, 0.6', to: '0.05, 0.6, 0.4, 0', size: 0.4, speed: 0.9, spread: 9, amount: 40, bright: true }, { name: 'Stars', from: '0.9, 1, 0.8, 1', to: '0.3, 1, 0.8, 0', size: 0.07, speed: 1.4, spread: 50, amount: 30, bright: true }]) },
  'wet-stone': { kind: 'material', title: 'Wet stone', description: 'Dark blue stone with a shine, as after rain.', main: 'stone.tres', text: `[gd_resource type="StandardMaterial3D" format=3]

[sub_resource type="FastNoiseLite" id="n"]
frequency = 0.012

[sub_resource type="NoiseTexture2D" id="t"]
seamless = true
as_normal_map = true
bump_strength = 14.0
noise = SubResource("n")

[resource]
albedo_color = Color(0.36, 0.42, 0.55, 1)
roughness = 0.3
normal_enabled = true
normal_texture = SubResource("t")
` },
} as const;
/** An effect or a material as an agent would lay it ready. What it looks like comes from Godot here too. */
function lay(folder: string, name: keyof typeof ONES) {
  const { text, main, ...about } = ONES[name], at = join(folder, name);
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, main), text);
  writeFileSync(join(at, 'part.json'), JSON.stringify({ name, ...about, main, version: '1.0.0', license: 'Made for me, free to use', from: 'Practice', files: [{ path: main }] }));
}
export const layPracticeEffect = (folder: string) => lay(folder, 'spirit-flame');
export function practiceEffects(home: string) {
  const making = join(home, 'practice-effects');
  for (const name of ['lantern-fire', 'wet-stone'] as const) { lay(making, name); keepPart(home, join(making, name)); }
  rmSync(making, { recursive: true, force: true });
}
