#!/usr/bin/env node
// Keeps a save of each version of a Godot game, and opens all of them in the game as it is now.
//   node saves.mjs keep <folder with project.godot> --as 1.2.0 [--moments start,late]     saves as the game does, and keeps it with the project
//   node saves.mjs check <folder with project.godot>     opens every kept save, and a damaged one, and says what a player would lose
//   node saves.mjs changed <folder with project.godot> --save 1.2.0-late --what coins --why "..."     this difference was meant
// All: [--in folder with the kept saves] [--scene res://x.tscn] [--helper play.gd]
// Only a game that saves in user:// can be tried: that place is an empty one here, so the person's own saves are never read or changed. It needs Godot 4.5 or newer.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { clear, gameIn, place, playOnce, ready } from '../godot/play.mjs';
import { testsOf } from '../translate/loose.mjs';

const SCRIPT = fileURLToPath(new URL('saves.gd', import.meta.url)), NOTE = 'what.json';
const NAME = /^[\w.-]{1,60}$/, NEEDS = `func save(game: Node, moment: String) -> void     # brings the game to that moment and saves, as the game itself does
func open(game: Node) -> void                     # opens the save, as when the player presses Continue
func saved(game: Node) -> Dictionary              # what a player has to find back, like { "coins": 12, "place": "harbour" }`;
/** What Godot itself puts in the place where a game saves. */
const NOT_SAVES = /^(?:logs|shader_cache|vulkan|\.godot)$/;

/** The place of the saves in one way of writing: each kind of computer has its own folder above it. */
const plainDir = dir => dir.replace(/^Library\/Application Support\//, '').replace(/^Godot\//, 'godot/');
/** A few starts of the game at once, and the answers in the order they were asked. */
async function few(jobs) {
  const out = [], left = jobs.map((run, i) => [run, i]);
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, async () => { for (let one; (one = left.shift());) out[one[1]] = await one[0](); }));
  return out;
}

const isObject = v => v !== null && typeof v === 'object';
/** A number that went through a file can differ in its last digit. */
const same = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)));

/** Everything that was there and is now gone or something else. What is new in the game is no loss. */
export function lost(was, now, at = '') {
  if (isObject(was) && isObject(now) && Array.isArray(was) === Array.isArray(now)) return Object.keys(was).flatMap(k => lost(was[k], now[k], at ? `${at}.${k}` : k));
  return same(was, now) ? [] : [{ what: at, was, now }];
}

/** Every file under a folder, seen from there. */
const files = (dir, at = '') => (existsSync(join(dir, at)) ? readdirSync(join(dir, at), { withFileTypes: true }) : []).flatMap(f => {
  const path = at ? `${at}/${f.name}` : f.name;
  return f.isDirectory() ? files(dir, path) : f.isFile() ? [path] : [];
});
const savesIn = dir => files(dir).filter(f => !NOT_SAVES.test(f.split('/')[0]));

/** The kept saves belong to the project and not to the game, or every player gets them too. */
const homeOf = root => { const { tests, name } = testsOf(root); return join(tests, 'saves', name); };

/** Where the code of a game writes outside user://. There it would meet what the person saved, or the game itself. */
export function elsewhere(files) {
  const all = [...files.values()].join('\n'), own = [...all.matchAll(/\b(\w+)\s*(?::\s*\w+\s*)?:?=\s*"res:\/\//g)].map(m => m[1]), out = [];
  for (const [path, code] of files) if (!/^@tool\b/m.test(code)) code.split('\n').forEach((line, i) => {
    const l = line.replace(/(^|\s)(?:#|\/\/).*/, ''), writes = /\bFileAccess\.\w*WRITE\w*|\.save(?:_encrypted\w*|_png|_webp|_jpg)?\(|\b(?:rename|copy|remove|make_dir\w*)_absolute\(/i.test(l);
    if (/\bget_system_dir\s*\(|\bget_(?:executable_path|data_dir|config_dir)\s*\(|\bget_environment\s*\(\s*"(?:HOME|USERPROFILE|\w*APPDATA|XDG_\w+)"|\bglobalize_path\s*\(\s*"res:|\bSystem\.IO\b|\bSpecialFolder\b/i.test(l) || (writes && (/"(?:res:\/\/|\/|[A-Za-z]:)/.test(l) || own.some(n => new RegExp(`\\b${n}\\b`).test(l))))) out.push(`${path}:${i + 1} ${l.trim().slice(0, 90)}`);
  });
  return out;
}

/** One start of the game. `from`: a folder with a save that has to be there first. `to`: where what it saved goes. */
async function once(game, job, { from, to, dir } = {}) {
  let left = [];
  const { ours, errors, wrong } = await playOnce(game.root, { helper: game.helper, scene: game.scene, moment: '', ...job }, {
    limit: 120_000, script: SCRIPT,
    fill: home => { if (from) cpSync(from, join(home, dir), { recursive: true }); },
    keep: home => {
      if (!dir) return;
      left = savesIn(join(home, dir)).map(f => ({ path: f, data: readFileSync(join(home, dir, f)) }));
      if (to) for (const f of left) { mkdirSync(dirname(join(to, f.path)), { recursive: true }); writeFileSync(join(to, f.path), f.data); }
    },
  });
  const say = kind => ours.find(o => o.kind === kind)?.what;
  if (!wrong.length && job.do !== 'where' && !say('saved')) wrong.push('The game ended by itself.');
  return { place: say('place'), saved: say('saved'), errors, wrong, left };
}

/** Where the game saves, seen from the empty place it gets here. The name of the game is part of it. */
async function dirOf(game) {
  let home = '';
  const { ours, wrong } = await playOnce(game.root, { do: 'where' }, { limit: 60_000, script: SCRIPT, fill: h => { home = h; } });
  const at = ours.find(o => o.kind === 'place')?.what;
  if (!at) throw Error(wrong[0] ?? 'Godot didn’t say where this game saves.');
  const dir = relative(realOf(home), realOf(at)).replaceAll('\\', '/');
  if (dir.startsWith('..')) throw Error(`This game saves outside its own place, in ${at}. That can't be tried without touching the person's saves.`);
  return dir;
}
/** Temporary folders can stand behind a link, and this one is gone again. */
const realOf = path => { try { return realpathSync(path); } catch { const up = dirname(path); return up === path ? path : join(realOf(up), path.slice(up.length).replace(/^[\\/]/, '')); } };

const shown = v => (v === undefined ? 'gone' : JSON.stringify(v));
const list = lines => [...new Set(lines)].slice(0, 12).map(l => `  - ${l}`).join('\n');

async function keep(game, kept, version, moments) {
  if (!NAME.test(version ?? '')) throw Error('Say which version this is: --as 1.2.0');
  for (const m of moments) if (!NAME.test(m)) throw Error(`"${m}" can't be the name of a moment: letters, digits, . _ and -.`);
  const dir = await dirOf(game);
  for (const moment of moments) {
    const name = `${version}-${moment}`, to = join(kept, name);
    if (existsSync(to)) throw Error(`${name} is there already. A kept save never changes: that is what makes it worth something.`);
    const half = place('cairvio-save-');
    try {
      const made = await once(game, { do: 'save', moment }, { dir, to: join(half, 'files') });
      if (made.wrong.length || made.errors.length) throw Error(`The game couldn't save at "${moment}".\n${list([...made.wrong, ...made.errors])}`);
      if (!made.left.length) throw Error(`The game wrote no file at "${moment}". Does func save(game, moment) save as the game does?`);
      // a save that can't even be opened by the version that made it proves nothing later
      const back = await once(game, { do: 'open' }, { dir, from: join(half, 'files') }), gone = back.wrong.length ? [] : lost(made.saved, back.saved);
      if (back.wrong.length || back.errors.length || gone.length) throw Error(`This version doesn't open its own save of "${moment}" well.\n${list([...back.wrong, ...back.errors, ...gone.map(g => `${g.what} was ${shown(g.was)} and is ${shown(g.now)}`)])}`);
      writeFileSync(join(half, NOTE), `${JSON.stringify({ version, moment, dir: plainDir(dir), saved: back.saved }, null, 2)}\n`);
      mkdirSync(kept, { recursive: true });
      // when the saves stand in the game itself, Godot has to pass over them
      writeFileSync(join(kept, '.gdignore'), '');
      cpSync(half, to, { recursive: true });
      console.log(`Kept ${name}: ${made.left.map(f => f.path).join(', ')}, with ${JSON.stringify(back.saved)}.`);
    } finally { clear(half); }
  }
}

const noteOf = (kept, name) => JSON.parse(readFileSync(join(kept, name, NOTE), 'utf8'));
const namesIn = kept => (existsSync(kept) ? readdirSync(kept, { withFileTypes: true }).filter(f => f.isDirectory() && existsSync(join(kept, f.name, NOTE))).map(f => f.name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) : []);

/** A save that was cut off halfway, or is empty: the game has to come up, and may not write over what is left of it. */
async function damaged(game, kept, name, dir) {
  const from = join(kept, name, 'files');
  const all = await few([['cut off halfway', b => b.subarray(0, b.length >> 1)], ['empty', b => b.subarray(0, 0)]].map(([how, cut]) => async () => {
    const half = place('cairvio-save-');
    try {
      const broken = files(from).map(path => ({ path, data: cut(readFileSync(join(from, path))) }));
      for (const f of broken) { mkdirSync(dirname(join(half, f.path)), { recursive: true }); writeFileSync(join(half, f.path), f.data); }
      const got = await once(game, { do: 'open' }, { dir, from: half });
      // that a file can't be read is said by the engine too, and is no mistake here
      const wrong = [...got.wrong, ...got.errors.filter(e => e.startsWith('SCRIPT ERROR'))];
      const over = how === 'empty' ? [] : broken.filter(f => f.data.length && !got.left.some(l => l.data.equals(f.data))).map(f => `${f.path} was written over, so nobody can repair it any more. Set it aside under another name first.`);
      return { how, lines: [...wrong, ...over] };
    } finally { clear(half); }
  }));
  return all.filter(b => b.lines.length);
}

async function check(game, kept) {
  const names = namesIn(kept);
  if (!names.length) throw Error(`No saves are kept yet in ${kept}. Start with: node saves.mjs keep <folder> --as <version>`);
  const dir = await dirOf(game);
  let bad = 0;
  const opened = await few(names.map(name => () => once(game, { do: 'open' }, { dir, from: join(kept, name, 'files') })));
  for (const [i, name] of names.entries()) {
    const note = noteOf(kept, name), got = opened[i];
    const meant = note.changed ?? [], gone = got.wrong.length ? [] : lost(note.saved, got.saved).filter(g => !meant.some(m => m.what === g.what && same(JSON.stringify(m.now ?? null), JSON.stringify(g.now ?? null))));
    const lines = [...got.wrong, ...got.errors, ...gone.map(g => `${g.what} was ${shown(g.was)} and is now ${shown(g.now)}`)];
    if (note.dir !== plainDir(dir)) lines.push(`players of ${note.version} have their saves in ${note.dir}, and the game now looks in ${plainDir(dir)}: they start with nothing. Did its name change? Set application/config/custom_user_dir_name to the old place, or bring the files over.`);
    if (lines.length) bad++;
    console.log(lines.length ? `${name}: a player loses something.\n${list(lines)}` : `${name}: everything is there${meant.length ? `, apart from ${meant.map(m => m.what).join(', ')}, as meant` : ''}.`);
  }
  const last = names.at(-1), broken = await damaged(game, kept, last, dir);
  for (const b of broken) console.log(`${last}, ${b.how}: the game doesn't handle it.\n${list(b.lines)}`);
  if (!broken.length) console.log(`${last}, damaged on purpose: the game still starts, and leaves what is left of the file.`);
  if (bad || broken.length) process.exitCode = 1;
}

/** Notes that a difference was meant, with why. Only what is different now can be noted. */
async function changed(game, kept, { save, what, why }) {
  if (!namesIn(kept).includes(save)) throw Error(`There is no kept save "${save}". There are ${namesIn(kept).join(', ') || 'none'}.`);
  if (!what || !why?.trim()) throw Error('Say what is different and why: --what coins --why "Coins are counted in tens now"');
  const note = noteOf(kept, save), got = await once(game, { do: 'open' }, { dir: await dirOf(game), from: join(kept, save, 'files') });
  if (got.wrong.length) throw Error(got.wrong[0]);
  const it = lost(note.saved, got.saved).find(g => g.what === what);
  if (!it) throw Error(`${what} isn't different in ${save}.`);
  note.changed = [...(note.changed ?? []).filter(c => c.what !== what), { ...it, now: it.now ?? null, why: why.trim() }];
  writeFileSync(join(kept, save, NOTE), `${JSON.stringify(note, null, 2)}\n`);
  console.log(`Noted for ${save}: ${what} was ${shown(it.was)} and is ${shown(it.now)}, because: ${why.trim()}`);
}

const USE = 'Use: node saves.mjs keep <folder> --as 1.2.0 [--moments start,late], or node saves.mjs check <folder>, or node saves.mjs changed <folder> --save name --what coins --why "...".';
async function main([what, folder, ...rest]) {
  if (!['keep', 'check', 'changed'].includes(what) || !folder) throw Error(USE);
  const o = {}, known = ['in', 'scene', 'helper', ...{ keep: ['as', 'moments'], check: [], changed: ['save', 'what', 'why'] }[what]];
  for (let i = 0; i < rest.length; i += 2) {
    const name = /^--(\w+)$/.exec(rest[i])?.[1];
    if (!known.includes(name) || rest[i + 1] === undefined) throw Error(`"${rest[i]}" isn't clear here. ${USE}`);
    o[name] = rest[i + 1];
  }
  const game = { ...gameIn(folder, o.helper), scene: o.scene ?? '' }, kept = resolve(o.in ?? homeOf(game.root));
  const code = game.helper ? readFileSync(join(game.root, game.helper.slice(6)), 'utf8') : '', missing = ['save', 'open', 'saved'].filter(f => !new RegExp(`^func ${f}\\(`, 'm').test(code));
  if (missing.length) throw Error(`play.gd in the game needs ${missing.map(f => `func ${f}`).join(', ')}:\n${NEEDS}`);
  const codeIn = (dir, at = '') => readdirSync(join(dir, at), { withFileTypes: true }).flatMap(f => { const path = at ? `${at}/${f.name}` : f.name; return /^(?:\.|node_modules$)/.test(f.name) || (!at && f.name === 'tests') ? [] : f.isDirectory() ? codeIn(dir, path) : /\.(?:gd|cs)$/.test(f.name) ? [path] : []; });
  const out = elsewhere(new Map(codeIn(game.root).map(f => [f, readFileSync(join(game.root, f), 'utf8')])));
  if (out.length) throw Error(`Nothing was started: this game may write outside user://, and there it could change the person's own saves.\n${list(out)}\nLet it save in user://.`);
  await ready(game.root);
  if (what === 'keep') await keep(game, kept, o.as, (o.moments ?? 'start').split(','));
  else if (what === 'check') await check(game, kept);
  else await changed(game, kept, o);
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
