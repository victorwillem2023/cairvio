#!/usr/bin/env node
// Has Godot show an effect or a material, so that what the person sees is what their game will show.
//   node film.mjs show <effect.tscn or material.tres> [--out folder] [--web]     films it in the dark and in daylight, --web as a browser shows it
//   node film.mjs copy <folder with project.godot> <res://effect.tscn> <folder>  takes it out of a game, with the files it needs
// It films in an empty game of its own, and opens nothing with a script in it. It needs Godot 4.5 or newer.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copyOut, wrongWith } from './data.mjs';
import { clear, godot, place, playOnce, ready } from './play.mjs';

/** One picture of a film, and how they stand together in one file. */
export const FILM = { width: 480, height: 300, frames: 36, columns: 6, fps: 12 };

/** The ways Godot can draw. The last one is the only one in a browser. */
const METHODS = ['forward_plus', 'mobile', 'gl_compatibility'];

/** Which Godot this computer has, like 4.8. */
export const version = () => /^\d+\.\d+(?:\.\d+)?/.exec(spawnSync(godot(), ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 20_000 }).stdout ?? '')?.[0] ?? '';

/** Films one effect or material into `out`: dark.webp and day.webp. `files`: what belongs to it, seen from `folder`. */
export async function film(folder, main, files, out, { method = 'forward_plus' } = {}) {
  const kind = /\.tscn$/i.test(main) ? 'effect' : 'material', wrong = wrongWith(folder, files, main, kind);
  if (wrong) throw Error(`This can't be filmed: ${wrong}.`);
  const root = place('cairvio-film-'), slash = f => f.replaceAll('\\', '/');
  try {
    for (const f of files) { mkdirSync(dirname(join(root, 'it', f)), { recursive: true }); cpSync(join(folder, f), join(root, 'it', f)); }
    writeFileSync(join(root, 'project.godot'), `config_version=5\n\n[application]\n\nconfig/name="Film"\n\n[rendering]\n\nrenderer/rendering_method="${METHODS.includes(method) ? method : METHODS[0]}"\nanti_aliasing/quality/msaa_3d=2\n`);
    await ready(root);
    mkdirSync(out, { recursive: true });
    const { ours, errors, wrong: bad } = await playOnce(root, { pictures: true, kind, main: `res://it/${slash(main)}`, out: slash(resolve(out)), film: FILM }, { limit: 180_000, most: 4000, size: `${FILM.width}x${FILM.height}`, script: 'film.gd' });
    const said = ours.find(o => o.kind === 'film')?.what;
    if (bad.length || !said) throw Error([...bad, ...errors].join('\n') || 'Godot made no film of it.');
    return { ...FILM, ...said, errors };
  } finally { clear(root); }
}

const USE = 'Use: node film.mjs show <effect.tscn or material.tres> [--out folder] [--web], or node film.mjs copy <folder with project.godot> <res://effect.tscn> <folder>.';
/** The game a file stands in, or its own folder when it is in none. */
const gameOf = dir => { for (let at = dir; ; at = dirname(at)) { if (existsSync(join(at, 'project.godot'))) return at; if (dirname(at) === at) return dir; } };
async function main([what, ...rest]) {
  if (what === 'version') { console.log(version()); return; }
  if (what === 'copy') {
    const [game, from, to, ...more] = rest;
    if (!to || more.length || !existsSync(join(game, 'project.godot'))) throw Error(USE);
    const got = copyOut(game, from.startsWith('res://') ? from : `res://${relative(resolve(game), resolve(game, from)).replaceAll('\\', '/')}`, to);
    const wrong = wrongWith(to, got.files, got.main, /\.tscn$/i.test(got.main) ? 'effect' : 'material');
    console.log(`${got.files.length} files are in ${resolve(to)}. "main" is ${got.main}, "files" are ${got.files.join(', ')}.`);
    if (wrong) throw Error(`It can't be kept like this: ${wrong}.`);
    return;
  }
  // a program names the folder, the files and where to; a person or an agent only the file
  if (what === 'job') { console.log(JSON.stringify(await film(...JSON.parse(readFileSync(rest[0], 'utf8'))))); return; }
  const o = {}, list = [];
  while (rest.length) { const x = rest.shift(); if (x === '--web') o.web = true; else if (x === '--out') o.out = rest.shift(); else list.push(x); }
  if (what !== 'show' || list.length !== 1 || !existsSync(list[0]) || !statSync(list[0]).isFile()) throw Error(USE);
  const file = resolve(list[0]), game = gameOf(dirname(file)), out = resolve(o.out ?? join(dirname(file), 'film')), copy = place('cairvio-copy-');
  let got;
  try {
    // only what it needs, however full its folder is
    const { main: name, files } = copyOut(game, relative(game, file).replaceAll('\\', '/'), copy);
    got = await film(copy, name, files, out, o.web ? { method: 'gl_compatibility' } : {});
  } finally { clear(copy); }
  console.log(`${join(out, 'dark.webp')} and ${join(out, 'day.webp')}: ${got.frames} pictures each, ${got.columns} in a row, ${got.frames / got.fps} seconds in all.${got.once ? ' It plays once.' : ''}`);
  if (got.errors.length) { console.log(`\nWhat Godot said is wrong:\n${got.errors.slice(0, 20).join('\n')}`); process.exitCode = 1; }
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
