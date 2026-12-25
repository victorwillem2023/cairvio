#!/usr/bin/env node
// Checks a rough 3D level: can a player of this size walk and jump from the start to the exit, and is there a place they never get out of?
//   node rough.mjs check <folder with project.godot> levels/one.tscn [--draw folder]     also a .glb from Blender
//   node rough.mjs blender <folder with project.godot> levels/one.tscn one.glb           the same level as a model at its real size, to build on in Blender
// The player, in metres: [--high 1.8] [--wide 0.8] [--step 0.3] [--jump 1.2] [--far 3] [--fall 6]. It needs Godot 4.5 or newer.
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gameIn, playOnce, ready } from '../godot/play.mjs';

const SCRIPT = fileURLToPath(new URL('rough.gd', import.meta.url));
/** How large the player is and what they can do, with the least and the most that makes sense. */
const PLAYER = { high: [1.8, 0.2, 20], wide: [0.8, 0.1, 10], step: [0.3, 0, 5], jump: [1.2, 0, 50], far: [3, 0, 100], fall: [6, 0, 1000] };
const spot = p => p.join(', ');

/** What was found, in words, and whether something is wrong. */
export function told(found) {
  const wrong = [], good = [], { places, trapped, hollow } = found;
  if (!found.start) wrong.push('There is no point named start. Put a Marker3D there, or an empty in Blender.');
  if (!found.exit) wrong.push('There is no point named exit.');
  if (found.nowhere) wrong.push('A player can’t stand at the start: there is no floor under it, or no room.');
  if (hollow.length) wrong.push(`A player falls or walks through ${hollow.slice(0, 8).join(', ')}${hollow.length > 8 ? ` and ${hollow.length - 8} more` : ''}. Switch on use_collision, or end the name in Blender in -col.`);
  for (const p of places) {
    if (!p.floor) wrong.push(`${p.name} (${spot(p.at)}) has no floor under it, or no room to stand.`);
    else if (!p.reached) wrong.push(`${p.name} (${spot(p.at)}) can’t be reached from the start${found.unsure ? ', as far as could be tried: there are very many spots to jump from here' : ''}.`);
    else good.push(p.jumps.length ? `${p.name} can be reached with ${p.jumps.length} ${p.jumps.length === 1 ? 'jump or fall' : 'jumps or falls'}: ${p.jumps.slice(0, 6).map(j => `${spot(j.from)} to ${spot(j.to)}`).join('; ')}${p.jumps.length > 6 ? '; and more' : ''}.` : `${p.name} can be reached on foot.`);
  }
  for (const t of trapped.slice(0, 8)) wrong.push(`A player can get into the place around ${spot(t.at)} (${t.metres} square metres), and from there never to the exit.`);
  return { wrong, good };
}

const USE = 'Use: node rough.mjs check <folder with project.godot> levels/one.tscn [--draw folder] [--high 1.8] [--wide 0.8] [--step 0.3] [--jump 1.2] [--far 3] [--fall 6], or node rough.mjs blender <folder with project.godot> levels/one.tscn one.glb.';
async function main([what, folder, file, ...rest]) {
  if (!['check', 'blender'].includes(what) || !folder || !file || file.startsWith('--')) throw Error(USE);
  const { root } = gameIn(folder), level = file.replace(/^res:\/\//, '').replaceAll('\\', '/');
  if (!existsSync(join(root, level)) || level.split('/').includes('..')) throw Error(`There is no ${level} in the game.`);
  if (what === 'blender') {
    if (rest.length !== 1 || extname(rest[0]).toLowerCase() !== '.glb') throw Error(USE);
    const out = resolve(rest[0]);
    if (existsSync(out)) throw Error(`${out} is there already, and somebody may have worked on it. Give another name.`);
    await ready(root);
    const { ours, errors, wrong } = await playOnce(root, { do: 'glb', level: `res://${level}`, out: out.replaceAll('\\', '/') }, { limit: 180_000, script: SCRIPT });
    if (wrong.length || !ours.some(o => o.kind === 'glb')) throw Error([...wrong, ...errors].join('\n') || 'No model came out of it.');
    console.log(`${out}: open it in Blender with File, Import, glTF. One metre there is one metre here. Walls that can’t be seen, a player and grid maps stay behind.`);
    return;
  }
  const player = Object.fromEntries(Object.entries(PLAYER).map(([k, [n]]) => [k, n]));
  let draw = '';
  for (let i = 0; i < rest.length; i += 2) {
    const name = /^--(\w+)$/.exec(rest[i])?.[1], value = rest[i + 1];
    if (name === 'draw' && value) { draw = resolve(value); continue; }
    if (!Object.hasOwn(PLAYER, name ?? '') || !value) throw Error(USE);
    const [, least, most] = PLAYER[name], n = Number(value);
    if (!(n >= least && n <= most)) throw Error(`--${name} is a number of metres from ${least} to ${most}.`);
    player[name] = n;
  }
  if (draw) mkdirSync(draw, { recursive: true });
  await ready(root);
  const { ours, errors, wrong } = await playOnce(root, { do: 'check', level: `res://${level}`, pictures: Boolean(draw), out: draw.replaceAll('\\', '/'), ...player }, { limit: 300_000, script: SCRIPT }), found = ours.find(o => o.kind === 'level')?.what;
  if (wrong.length || !found) throw Error([...wrong, ...errors].join('\n') || 'Godot ended by itself.');
  const { wrong: bad, good } = told(found);
  console.log(`${level}: ${found.size.map(n => `${n} m`).join(' by ')}, for a player of ${player.high} m high and ${player.wide} wide, who steps up ${player.step}, jumps ${player.jump} high and ${player.far} far, and falls ${player.fall} at most.${found.cell > player.wide * 0.4 ? ` It is so large that it was looked at in squares of ${found.cell.toFixed(1)} m, so a narrow door can be missed.` : ''}\n`);
  for (const l of [...good, ...bad]) console.log(`- ${l}`);
  for (const p of ours.filter(o => o.kind === 'picture')) console.log(p.what);
  if (errors.length) console.log(`\nErrors in the level:\n${errors.slice(0, 20).join('\n')}`);
  if (bad.length || errors.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
