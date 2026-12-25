#!/usr/bin/env node
// Plays the same route in several versions of a Godot game, one after another on this computer, and says from which version on it got slower.
//   node pace.mjs <folder with project.godot> [v1.0 v1.1 ...]     these versions and the game as it is now. Without them, the last four tags of git
//   node pace.mjs <folder with project.godot> --route "by:careful:20"     keeps this as the route, in tests/pace.json of the project
// [--quick] leaves out what there is to draw. The steps of a route are those of play.mjs, like by:careful:20, Right:5 or go:300.
// Nothing it measured is kept: numbers of another day or another computer can't be compared. It needs Godot 4.5 or newer, and git.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clear, gameIn, place, playOnce, ready, stepOf } from '../godot/play.mjs';
import { testsOf } from '../translate/loose.mjs';

const TIMES = 4;
/** Slower counts from here on: a fifth more, and enough to matter. Less can be the computer. */
const MORE = 1.2, MS = 0.15;

const git = (dir, args, { env = {}, input } = {}) => { const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, input, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env } }); return r.status === 0 ? r.stdout.trim() : null; };

/** The game of an earlier version, laid out in a folder of its own. The project itself stays as it is. */
function laid(root, version) {
  const at = git(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${version}^{commit}`]), top = git(root, ['rev-parse', '--show-toplevel']), prefix = git(root, ['rev-parse', '--show-prefix']) ?? '';
  if (!at) throw Error(`git knows no version "${version}" of this project.`);
  const all = (git(top, ['ls-tree', '-r', '-z', '--name-only', at]) ?? '').split('\0'), games = all.filter(f => /(?:^|\/)project\.godot$/.test(f)).map(f => f.slice(0, -'project.godot'.length));
  const from = games.includes(prefix) ? prefix : games.length === 1 ? games[0] : null;
  if (from === null) throw Error(`The game isn't found in ${version}.`);
  const dir = place('cairvio-pace-'), to = join(dir, 'game');
  // by way of a list of its own, so that the person's stays as it is and large files kept elsewhere (LFS) come along
  const env = { GIT_INDEX_FILE: join(dir, 'list') };
  if (git(top, ['read-tree', at], { env }) === null || git(top, ['checkout-index', '-z', '--stdin', `--prefix=${to.replaceAll('\\', '/')}/`], { env, input: all.filter(f => f.startsWith(from)).join('\0') }) === null) { clear(dir); throw Error(`${version} can't be taken out of git.`); }
  return { dir, root: join(to, from) };
}

const text = f => existsSync(f) ? readFileSync(f, 'utf8').replaceAll('\r\n', '\n') : '', imported = to => existsSync(join(to, '.godot/imported')) ? readdirSync(join(to, '.godot/imported')) : [];
/** An error that means that a part of the game isn't there. A version without it is fast for the wrong reason. */
export const broken = errors => errors.find(e => /parse error|compile error|fail(?:ed|ure) (?:to )?(?:load|open|instantiate)|failed loading|can(?:'|no)t (?:open|load|preload)|could not (?:find|load|preload|resolve)|no loader found|nonexistent|does not exist|missing dependenc/i.test(e));

/** What Godot already made of the pictures, models and sounds comes along: it looks itself which files were different then, but not which settings, so those are looked at here. */
function taken(root, to, at = '') {
  if (!at && existsSync(join(root, '.godot'))) cpSync(join(root, '.godot'), join(to, '.godot'), { recursive: true, filter: f => !/[\\/]\.godot[\\/](?:play|editor|mono)\b/.test(f) });
  for (const f of readdirSync(join(to, at), { withFileTypes: true })) {
    const path = join(at, f.name);
    if (f.isDirectory()) { if (!f.name.startsWith('.')) taken(root, to, path); continue; }
    if (f.name.endsWith('.import')) {
      const own = text(join(to, path)), made = /\.godot\/imported\/([^"]+-[0-9a-f]{32})\./.exec(own)?.[1];
      if (made && own !== text(join(root, path))) for (const old of imported(to)) if (old.startsWith(`${made}.`)) rmSync(join(to, '.godot/imported', old), { force: true });
    } else if (!existsSync(join(to, `${path}.import`)) && existsSync(join(root, `${path}.import`))) cpSync(join(root, `${path}.import`), join(to, `${path}.import`));
  }
}

/** Every frame at its shortest over all plays: what else the computer did is no fault of the game. Then the middle one, and the slowest in a hundred, but five at least: one alone says nothing. */
export function sum(plays) {
  const all = plays.map(p => p.flat()), n = Math.min(...all.map(p => p.length)), times = Array.from({ length: n }, (_, i) => Math.min(...all.map(p => p[i])) / 1000).sort((a, b) => a - b), few = times.slice(-Math.max(5, Math.round(n / 100)));
  return { frames: n, middle: times[n >> 1] ?? 0, slowest: few.reduce((a, b) => a + b, 0) / few.length };
}

/** What got worse from one version to the next. */
export function worse(before, now) {
  const out = [], times = (a, b) => `${(b / Math.max(a, 0.001)).toFixed(1)} times`;
  for (const [key, what] of [['middle', 'an ordinary frame'], ['slowest', 'the slowest frames']]) if (now[key] > before[key] * MORE && now[key] - before[key] > MS) out.push(`${what} ${now[key].toFixed(2)} ms, ${times(before[key], now[key])} as long`);
  for (const [key, what, least] of [['calls', 'draw calls', 50], ['triangles', 'triangles', 50_000]]) if (before[key] !== undefined && now[key] > before[key] * MORE && now[key] - before[key] > least) out.push(`${now[key]} ${what}, ${times(before[key], now[key])} as many`);
  return out;
}

export function table(rows) {
  const most = Math.max(...rows.map(r => r.slowest), 0.001), wide = Math.min(20, Math.max(7, ...rows.map(r => r.name.length))), draws = rows.some(r => r.calls !== undefined);
  const line = (name, a, b, c, d, bar) => `${name.slice(0, wide).padEnd(wide)}  ${a.padStart(8)}  ${b.padStart(11)}${draws ? `  ${c.padStart(10)}  ${d.padStart(10)}` : ''}  ${bar}`.trimEnd();
  return [line('version', 'ordinary', 'slowest', 'draw calls', 'triangles', ''), ...rows.map(r => line(r.name, `${r.middle.toFixed(2)} ms`, `${r.slowest.toFixed(2)} ms`, String(r.calls ?? ''), String(r.triangles ?? ''), '█'.repeat(Math.max(1, Math.round(r.slowest / most * 28)))))].join('\n');
}

const USE = 'Use: node pace.mjs <folder with project.godot> [versions] [--quick], or node pace.mjs <folder with project.godot> --route "by:careful:20".';
async function main([folder, ...rest]) {
  if (!folder || folder.startsWith('--')) throw Error(USE);
  const { root, helper } = gameIn(folder), { tests, name } = testsOf(root), file = join(tests, `pace${name && `-${name}`}.json`), quick = rest.includes('--quick'), given = rest.filter(a => a !== '--quick');
  if (given[0] === '--route') {
    const steps = (given[1] ?? '').split(' ').filter(Boolean);
    if (given.length !== 2 || !steps.length) throw Error(USE);
    if (steps.map(stepOf).some(s => s.do === 'turn')) throw Error('A route turns no numbers: then it isn’t the same game.');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ route: steps, seed: 1 }, null, 2)}\n`);
    console.log(`The route is ${steps.join(' ')}, in ${file}. Keep it the same from now on: with another one, the versions can't be compared.`);
    return;
  }
  if (given.some(a => a.startsWith('--'))) throw Error(USE);
  if (!existsSync(file)) throw Error(`There is no route yet. Choose one that shows the busiest parts of the game: node pace.mjs <folder> --route "by:careful:20"`);
  const { route, seed } = JSON.parse(readFileSync(file, 'utf8')), steps = route.map(stepOf);
  if (readdirSync(root).some(f => f.endsWith('.csproj'))) throw Error('This game is made in C#, and its earlier versions would have to be built one by one. That isn’t done here.');
  const versions = given.length ? given : (git(root, ['tag', '--sort=-version:refname', '--sort=-creatordate', '--merged', 'HEAD']) ?? '').split('\n').filter(Boolean).slice(0, 4).reverse();
  if (versions.length > 8) throw Error('At most eight versions at once.');
  if (!versions.length) console.log('There is no earlier version with a tag, so there is nothing to compare with yet.\n');

  const rows = [{ name: 'now', root, helper }], skipped = [], places = [], said = new Map();
  let times = TIMES;
  try {
    // first the game as it is now, so that the others can take over what Godot makes of it
    await ready(root);
    for (const version of [...versions].reverse()) {
      try {
        const old = laid(root, version);
        places.push(old.dir);
        taken(root, old.root);
        const own = gameIn(old.root);
        // a version from before there was a play.gd is played by the one of today
        if (helper && !own.helper) { mkdirSync(dirname(join(old.root, helper.slice(6))), { recursive: true }); writeFileSync(join(old.root, helper.slice(6)), readFileSync(join(root, helper.slice(6)))); }
        rows.unshift({ name: version, root: old.root, helper: own.helper || helper });
      } catch (e) { skipped.push(`${version}: ${e.message}`); }
    }
    for (const r of rows) {
      r.plays = [];
      try { await ready(r.root); } catch (e) { r.wrong = e.message; }
    }
    const play = async (r, more, options) => {
      const { ours, errors, wrong } = await playOnce(r.root, { helper: r.helper, seed, steps, ...more }, options), seen = ours.filter(o => o.kind === (more.speed === 'time' ? 'times' : 'drawn')).map(o => o.what);
      if (wrong.length || seen.length < steps.length + 1) r.wrong = wrong[0] ?? `The game ended by itself halfway.${errors.length ? ` ${errors[0]}` : ''}`;
      else if (broken(errors)) r.wrong = `A part of the game can't be loaded, so its speed says nothing. ${broken(errors)}`;
      else for (const e of errors) said.set(e.replace(/ \(\d+ times\)$/, ''), r.name);
      return seen;
    };
    // in turns, so that a moment in which the computer is busy hits every version
    const rounds = async () => { for (let i = 0; i < TIMES; i++) for (const r of rows) if (!r.wrong) r.plays.push((await play(r, { pictures: false, speed: 'time' }, { limit: 300_000 })).slice(1).map(s => s.times)); };
    await rounds();
    // what looks slower is measured once more before anything is said about it
    const now = rows.filter(r => !r.wrong).map(r => sum(r.plays));
    if (now.some((s, i) => i && worse(now[i - 1], s).length)) { times *= 2; await rounds(); }
    if (!quick) for (const r of rows) if (!r.wrong) { const seen = await play(r, { pictures: true, speed: 'draw', whole: true }, { limit: 300_000, size: '640x360' }); if (!r.wrong) for (const key of ['calls', 'triangles']) r[key] = Math.max(...seen.map(s => s[key])); }
  } finally { for (const dir of places) clear(dir); }

  for (const r of rows) if (r.wrong) skipped.push(`${r.name}: ${r.wrong}`);
  const good = rows.filter(r => !r.wrong).map(r => ({ ...r, ...sum(r.plays) }));
  if (good.at(-1)?.name !== 'now') throw Error(`The game as it is now can't play the route.\n${skipped.join('\n')}`);
  console.log(`The route ${route.join(' ')}, ${times} times in each version, on this computer. The time is what the game itself works for a frame, without drawing.\n\n${table(good)}\n`);
  if (skipped.length) console.log(`Not measured:\n${skipped.map(s => `  ${s.split('\n')[0]}`).join('\n')}\n`);
  const frames = new Set(good.map(r => r.frames));
  if (frames.size > 1) console.log('Not every version played equally long, so compare them with care.\n');
  if (said.size) console.log(`Errors while it played:\n${[...said].slice(0, 10).map(([e, name]) => `  ${name}: ${e}`).join('\n')}\n`);
  let slower = false;
  for (let i = 1; i < good.length; i++) { const w = worse(good[i - 1], good[i]); if (w.length) { slower = true; console.log(`${good[i].name} is slower than ${good[i - 1].name}: ${w.join('; ')}.`); } }
  // many small steps are how a game gets slow
  if (good.length > 2) { const w = worse(good[0], good.at(-1)); if (w.length && !slower) { slower = true; console.log(`Bit by bit, now is slower than ${good[0].name}: ${w.join('; ')}.`); } }
  if (slower) { console.log('What costs the most stands in: play.mjs speed.'); process.exitCode = 1; }
  else if (good.length > 1) console.log('No version is clearly slower than the one before it.');
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
