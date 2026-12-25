import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Found } from '../shared/found';
import { runNode } from './computer';

/** Pictures from a real game engine, of a scene that is only data. So far that is Godot, with the script of its free tool. */

export interface Pictured { png: Buffer; /** What in the scene couldn't be used, in words for who made it. */ trouble: string[] }
export type Engine = (scene: string) => Promise<Pictured>;

/** Where the Godot game of a project is, or null when it has none: in `game`, in the project itself, or in another folder of it. */
export function godotIn(project: string): string | null {
  const has = (d: string) => existsSync(join(d, 'project.godot')), near = ['game', '.'].map((d) => join(project, d)).find(has);
  if (near) return near;
  try { return readdirSync(project, { withFileTypes: true }).filter((f) => f.isDirectory() && !/^(?:\.|node_modules$)/.test(f.name)).map((f) => join(project, f.name)).sort().find(has) ?? null; } catch { return null; }
}

/** Every ready-made thing a scene names. */
export function namesIn(scene: string): { name: string; what: Found['what'] }[] {
  const all = new Map<string, { name: string; what: Found['what'] }>();
  const add = (name: unknown, what: Found['what']) => { if (typeof name === 'string') all.set(`${what} ${name}`, { name, what }); };
  const walk = (v: unknown) => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    add(o.model, 'model'); add(o.scatter, 'model'); add(o.surface, 'surface'); add(o.sky, 'sky');
    Object.values(o).forEach(walk);
  };
  walk(JSON.parse(scene));
  return [...all.values()];
}

/** `script`: play.mjs of the Godot tool. `place`: where a ready-made thing stands, fetched first when it has to be. */
export const godotEngine = (script: string, place: (name: string, what: Found['what']) => Promise<string>, size = '1280x800'): Engine => async (scene) => {
  let names: ReturnType<typeof namesIn>;
  try { names = namesIn(scene); } catch (e) { throw Error(`The scene is no JSON: ${e instanceof Error ? e.message : e}`); }
  const things: Record<string, string> = {}, missing: string[] = [];
  await Promise.all(names.map(async ({ name, what }) => { try { things[`${what} ${name}`] = await place(name, what); } catch (e) { missing.push(e instanceof Error ? e.message : String(e)); } }));
  const dir = await mkdtemp(join(tmpdir(), 'cairvio-engine-'));
  try {
    const [from, list, out] = ['scene.json', 'things.json', 'picture.png'].map((f) => join(dir, f)) as [string, string, string];
    await Promise.all([writeFile(from, scene), writeFile(list, JSON.stringify(things))]);
    const said = await new Promise<string>((done, fail) => {
      runNode([script, 'scene', from, out, '--things', list, '--size', size], { cwd: dir, timeout: 330_000, maxBuffer: 16 << 20 }, (e, text, err) => (e ? fail(Error(err.trim() || 'Godot made no picture.')) : done(text)));
    });
    return { png: await readFile(out), trouble: [...missing, ...said.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2))] };
  } finally { await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
};

/** Whether Godot is on this computer, asked of the script that will look for it. */
export const hasGodot = (script: string) => new Promise<boolean>((done) => { runNode([script, 'where'], { cwd: tmpdir(), maxBuffer: 1 << 20, timeout: 20_000 }, (e) => done(!e)); });

/** The pictures a page takes from beside it. */
export const besideIn = (html: string) => [...new Set([...html.matchAll(/\ba\/([\da-f]{16}\.\w+)/g)].map((m) => m[1]!))];

/** Said to the agent that draws a look, or changes one. */
export const enginePrompt = (scenes: { address: string; scene: string }[], fence: (name: string, body: string) => string) => `This game is made in Godot, and the person has to see what the engine really makes of it, not a drawing. So everything of the world is a picture from Godot. Make it with "picture", from a scene in JSON; only what a game itself puts over its picture, like points, a bar or a button, is HTML.
${scenes.map((s) => `\nThe picture ${s.address} was made from this scene. Change it with "picture", with "of" and "changes", and put the new address in the page:\n${fence('scene', s.scene)}\n`).join('')}
A scene: { "nodes": [...] }. A node is { "new": "<class of Godot 4>", <its properties by their Godot names>, "children": [...] }. A resource in a property is written the same way: "mesh": { "new": "BoxMesh", "size": [1, 1, 1] }. Colours are "#rrggbb", vectors are lists, choices go by their name in the editor ("AgX", "Alpha Scissor"). No scripts; a shader is text in { "new": "Shader", "code": "..." }, without lines that start with # and without while. Metres, y is up. More than Godot has:
- { "model": "rock_07", "position": [0, 0, 0] }: a ready-made model from "find". { "surface": "forrest_ground_01", "across": 2 } is a material, and { "sky": "mossy_forest" } fits in "sky_material".
- { "ground": { "size": [80, 80], "height": 4, "between": 20, "calm": 6, "seed": 3 }, "material": {...} }: hills, flat for "calm" metres round the middle. "on_ground": true puts a node on it.
- { "scatter": "grass_medium_01", "count": 3000, "in": [-10, -20, 10, 4], "scale_between": [0.7, 1.3], "away": [[0, 0, 2], [0, 4, 0, -9, 1]] }: many copies on the ground between those x and z, away from a place (x, z, how far) or a strip (x, z to x, z, how far). It takes a mesh too.
- "look_at": [0, 1, 0] turns a camera or a light to a point.
Always a Camera3D or Camera2D, light, and a WorldEnvironment with a sky, fog and tonemap for 3D. A 2D game is made of Polygon2D, Line2D, lights and shaders in the same way. What makes a picture good: one clear thing the eye lands on, near, middle and far, light from the side or behind, a few materials that belong together, and shapes you know from the subject. The player is in it, in the middle of doing what the game is about, seen from where the game's camera will be.`;
