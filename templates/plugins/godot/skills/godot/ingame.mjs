#!/usr/bin/env node
// Shows one character in a scene of its game, made by Godot itself: from every side in 3D, one picture in 2D.
//   node ingame.mjs <folder with project.godot> <the character: res://characters/nel.glb> <the scene: res://level.tscn> picture.webp [walk [0.59]]
// With the name of a movement it films that instead: one round of it, and with a number it goes that many metres ahead meanwhile.
// It prints what is in the picture as one line of JSON. Nothing in the game is changed.
import { existsSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { heldBy, playOnce, ready } from './play.mjs';

const FRAMES = 24, SIZE = '480x600';
const inGame = f => /^res:\/\/(?!.*(?:^|\/)\.\.(?:\/|$)).+/.test(f);

export async function show(folder, character, scene, out, move = '', metres = '0') {
  const root = resolve(folder);
  if (!existsSync(join(root, 'project.godot'))) throw Error(`There is no project.godot in ${root}.`);
  for (const f of [character, scene]) if (!inGame(f) || !existsSync(join(root, f.slice(6)))) throw Error(`There is no ${f} in the game.`);
  await ready(root);
  const { ours, errors, wrong } = await playOnce(root, { pictures: true, character, scene, move, metres: Number(metres) || 0, frames: FRAMES, out: resolve(out).replaceAll('\\', '/') }, { limit: 300_000, size: SIZE, script: fileURLToPath(new URL('ingame.gd', import.meta.url)) });
  const made = ours.find(o => o.kind === 'made')?.what;
  if (wrong.length) throw Error(wrong.join('\n'));
  if (!made) throw Error(['The game ended by itself before the picture was there.', ...errors.slice(0, 5)].join('\n'));
  return { ...made, errors: errors.slice(0, 20) };
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  const given = process.argv.slice(2);
  if (given.length < 4 || given.length > 6) { console.error('node ingame.mjs <folder with project.godot> <res://the character> <res://the scene> picture.webp [movement [metres]]'); process.exitCode = 1; } else { if (process.env.CAIRVIO_HELD) heldBy(); show(...given).then(m => console.log(JSON.stringify(m)), e => { console.error(e.message); process.exitCode = 1; }); }
}
