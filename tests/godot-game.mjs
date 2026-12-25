// A small Godot game for a test, and a way to run a script of the Godot plugin on it.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

const skills = join(import.meta.dirname, '../templates/plugins/godot/skills');
export const engine = [process.env.GODOT, ...(process.env.PATH ?? '').split(delimiter).map(d => join(d, 'godot'))].find(f => f && existsSync(f)), NONE = { skip: !engine && 'there is no Godot here' };
/** A small game with these files, gone after the test. */
export function game(t, files, config = '') {
  const dir = mkdtempSync(join(tmpdir(), 'godot-release-')), root = join(dir, 'game');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const all = { 'project.godot': `config_version=5\n[application]\nconfig/name="Coin Quest"\nrun/main_scene="res://main.tscn"\n${config}`, ...files };
  for (const [f, text] of Object.entries(all)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); }
  return root;
}
export const run = (script, ...args) => { const r = spawnSync(process.execPath, [join(skills, script), ...args], { encoding: 'utf8', env: { ...process.env, GODOT: engine ?? '' } }); return { ...r, said: r.stdout + r.stderr }; };
export const scene = (type, rest = '') => `[gd_scene format=3]\n[ext_resource type="Script" path="res://main.gd" id="1"]\n[sub_resource type="LabelSettings" id="b"]\nfont_size = 48\n[node name="Main" type="${type}"]\nscript = ExtResource("1")\n${rest}`;
