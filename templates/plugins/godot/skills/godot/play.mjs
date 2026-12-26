#!/usr/bin/env node
// Plays a Godot game without the person: to look at it at any spot, or many whole games in seconds to see how hard it is.
//   node play.mjs look <folder with project.godot> Right:2 Right+Space:0.5 wait:1 go:300 by:careful:3 click:0.5,0.4 turn:engine=1.2
//   node play.mjs runs <folder with project.godot> --by careful,bold --turn engine=0.8,1,1.2 --times 5
//   node play.mjs look <folder with project.godot> pad-stick-right=0.5+pad-a:1     buttons and sticks of a controller. With --pad every key and action goes over it
//   node play.mjs who <folder with project.godot>     the players its play.gd has, and what stands where, as JSON
//   node play.mjs speed <folder with project.godot> by:careful:30     the slowest moments, and what costs the most to draw
//   node play.mjs scene scene.json picture.png [--scans <folder with fetched models>] [--size 1280x720]     a scene written down as data, scene.gd says how
// Nothing the person saved in the game is read or changed. It needs Godot 4.5 or newer.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { availableParallelism, homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const win = process.platform === 'win32';
const isFile = f => { try { return statSync(f).isFile(); } catch { return false; } };
const onPath = names => (process.env.PATH ?? process.env.Path ?? '').split(delimiter).filter(Boolean).flatMap(d => names.map(n => join(d, n + (win ? '.exe' : '')))).find(isFile);
export const SIZE = /^\d{2,4}x\d{2,4}$/;
/** Where a game keeps its play.gd. */
export const HELPERS = ['play.gd', 'tests/play.gd', 'tools/play.gd'];

export function godot() {
  const { env } = process;
  const found = [env.GODOT, onPath(['godot', 'godot4']), join(env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links', 'godot.exe'), join(env.USERPROFILE ?? '', 'Godot', 'Godot.exe'), join(env.ProgramFiles ?? '', 'Godot', 'Godot.exe'), '/Applications/Godot.app/Contents/MacOS/Godot'].find(f => f && isFile(f));
  if (!found) throw Error('Godot was not found on this computer. It is free: https://godotengine.org/download/');
  return found;
}

const number = (text, what, least, most) => { const n = Number(text); if (!text || !Number.isFinite(n) || n < least || n > most) throw Error(`${what} is a number from ${least} to ${most}, not "${text}".`); return n; };
const turned = text => { const m = /^([^=]+)=(.+)$/.exec(text ?? ''); if (!m) throw Error(`Say what to turn like engine=1.2, not "${text}".`); return [m[1], m[2]]; };

/** The parts of a controller, by the names of an Xbox one. A stick and a trigger can be held halfway: pad-stick-right=0.5. `look` is the right stick. */
const PART = /^pad-(?:[abxy]|[lr]b|[lr]3|up|down|left|right|start|back|(?:(?:stick|look)-(?:up|down|left|right)|[lr]t)(?:=(?:0?\.\d+|1(?:\.0+)?))?)$/;

/** `Right+Space:0.5` and its kind, as something to do. */
export function stepOf(text) {
  const [what, ...rest] = text.split(':'), more = rest.join(':');
  if (!more) throw Error(`"${text}" says no time or spot. Like Right:2, wait:1, go:300, by:careful:3, click:0.5,0.4 or turn:engine=1.2.`);
  if (what === 'go') return { do: 'go', what: more, say: `going to ${more}` };
  if (what === 'turn') { const [key, value] = turned(more); return { do: 'turn', key, value: number(value, key, -1e9, 1e9) }; }
  if (what === 'click') { const [x, y] = more.split(',').map(n => number(n, 'A place to click', 0, 1)); if (y === undefined) throw Error('A click needs two numbers from 0 to 1: from the left and from the top.'); return { do: 'click', x, y, say: `a click at ${x}, ${y}` }; }
  const seconds = number(rest.at(-1), 'The time in seconds', 0.01, 600);
  if (what === 'by') return { do: 'by', what: rest.slice(0, -1).join(':'), seconds, say: `${seconds} s played${rest.length > 1 ? ` ${rest[0]}` : ''}` };
  if (rest.length > 1) throw Error(`"${text}" isn't clear. Like Right+Space:0.5.`);
  const keys = what === 'wait' ? [] : what.split('+').filter(Boolean);
  const odd = keys.find(k => k.startsWith('pad-') && !PART.test(k));
  if (odd) throw Error(`"${odd}" is no part of a controller. There are pad-a, b, x, y, lb, rb, l3, r3, up, down, left, right, start and back, and pad-stick-right, pad-look-up, pad-lt and pad-rt, which take how far too: pad-stick-right=0.5.`);
  return { do: 'hold', keys, seconds, say: keys.length ? `${keys.join(' and ')} for ${seconds} s` : `${seconds} s of waiting` };
}

/** Every mix of the numbers to turn: `engine=1,2` with `fuel=3,4` is four. */
export const mixes = turns => turns.map(turned).reduce((all, [key, values]) => all.flatMap(a => values.split(',').map(v => [...a, [key, number(v, key, -1e9, 1e9)]])), [[]]);

const short = n => String(Math.round(n * 100) / 100);
/** What came out of the runs of one way to play: how they ended, and of each number the lowest, the middle and the highest. */
export function sum(runs) {
  const ends = new Map();
  for (const r of runs) ends.set(r.end || 'not over', (ends.get(r.end || 'not over') ?? 0) + 1);
  const spread = list => { const s = [...list].sort((a, b) => a - b); return s[0] === s.at(-1) ? short(s[0]) : `${short(s[0])} / ${short((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2)} / ${short(s.at(-1))}`; };
  const keys = [...new Set(runs.flatMap(r => Object.keys(r.state)))].filter(k => k !== 'end' && runs.every(r => typeof r.state[k] === 'number'));
  return [`${[...ends].sort((a, b) => b[1] - a[1]).map(([e, n]) => `${e} ${n}x`).join(', ')}`, `seconds ${spread(runs.map(r => r.seconds))}`, ...keys.map(k => `${k} ${spread(runs.map(r => r.state[k]))}`)].join(' | ');
}

/** Every file of the game with when it was saved. */
function printOf(root) {
  const seen = [], been = new Set();
  const walk = dir => { const real = realpathSync(dir); if (been.has(real)) return; been.add(real); for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (f.name.startsWith('.') || f.name === 'node_modules' || /\.(?:uid|import)$/.test(f.name)) continue;
    const path = join(dir, f.name);
    try { const s = statSync(path); if (s.isDirectory()) { if (!existsSync(join(path, '.gdignore'))) walk(path); } else seen.push(`${path} ${s.mtimeMs}`); } catch { /* it just went */ }
  } };
  walk(root);
  return createHash('sha256').update(seen.sort().join('\n')).digest('hex');
}

/** What a controller could not do, as lines to read. */
export const without = lacks => (lacks.length ? `\nA controller can't do all that the player did: no button or stick does ${lacks.map(l => `"${l}"`).join(', ')}. Give each an action in the Input Map, with something on a controller.` : '');

const running = new Set();
const end = run => { if (!run.pid) return; if (win) spawnSync('taskkill', ['/pid', String(run.pid), '/T', '/F'], { windowsHide: true }); else try { process.kill(-run.pid, 'SIGKILL'); } catch { /* it ended by itself */ } };
/** Folders for a moment. One that is cut off takes them along. */
const places = new Set();
export const place = name => { const dir = mkdtempSync(join(tmpdir(), name)); places.add(dir); return dir; };
export const clear = dir => { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); places.delete(dir); };
process.on('exit', () => { running.forEach(end); for (const dir of places) try { clear(dir); } catch { /* still held */ } });
for (const how of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(how, () => process.exit(1));

/** A program that shows the rounds holds this line open. Once it lets go, or is gone, the games end here and take their folders along: Windows has no gentler way to ask. */
export function heldBy() {
  process.stdin.on('close', () => process.exit(1)).on('error', () => process.exit(1)).resume();
  process.stdin.unref?.();
}

/** The memory of a program and what it started, in MB. 0 when the computer doesn't say. */
function memory(pid) {
  const say = (p, a) => spawnSync(p, a, { encoding: 'utf8', windowsHide: true }).stdout ?? '';
  if (win) return Number((/"([\d.,\s\u00a0\u202f']+) K"/.exec(say('tasklist', ['/fi', `PID eq ${pid}`, '/fo', 'csv', '/nh']))?.[1] ?? '0').replace(/\D/g, '')) / 1024;
  return say('ps', ['-A', '-o', 'pgid=,rss=']).split('\n').map(l => l.trim().split(/\s+/).map(Number)).reduce((n, [group, kb]) => (group === pid ? n + kb : n), 0) / 1024;
}

export function start(program, args, { env = {}, limit, most = 0 }) {
  return new Promise((done, fail) => {
    let text = '', late = false, big = false;
    const run = spawn(program, args, { env: { ...process.env, ...env }, windowsHide: true, detached: !win, stdio: ['ignore', 'pipe', 'pipe'] });
    running.add(run);
    const timer = setTimeout(() => { late = true; end(run); }, limit);
    const watch = most && setInterval(() => { if (memory(run.pid) > most) { big = true; end(run); } }, 700);
    for (const s of [run.stdout, run.stderr]) s.setEncoding('utf8').on('data', d => { text += d; if (text.length > 5e6) text = text.slice(-4e6); });
    run.on('error', e => { clearTimeout(timer); clearInterval(watch); running.delete(run); fail(e); });
    run.on('close', code => { clearTimeout(timer); clearInterval(watch); running.delete(run); done({ text, code, late, big }); });
  });
}

/** What the game printed, apart from what this tool has it say. The same mistake each frame counts once. */
export function heard(text) {
  const all = text.replace(/\x1b\[[\d;]*m/g, '').split(/\r?\n/), ours = [], errors = new Map();
  all.forEach((l, i) => {
    if (l.startsWith('@play ')) { try { ours.push(JSON.parse(l.slice(6))); } catch { /* cut off */ } }
    // what the engine says of the graphics card, or of what it still held when it ended, is no mistake of the game
    else if (/^(?:SCRIPT |USER |SHADER )?ERROR: /.test(l) && !/\(\.?\/?(?:drivers|servers|core\/templates)\//.test(all[i + 1] ?? '')) { const at = /^\s+at: (.*)/.exec(all[i + 1] ?? '')?.[1], say = `${l}${at ? ` (${at})` : ''}`; errors.set(say, (errors.get(say) ?? 0) + 1); }
  });
  return { ours, errors: [...errors].map(([e, n]) => (n > 1 ? `${e} (${n} times)` : e)) };
}

/** An empty place for a game to save, so the person's own stays as it is. Also taking in files can start code of the game. */
export async function away(run) {
  const home = place('cairvio-play-'), mac = process.platform === 'darwin';
  try { return await run(home, win ? { APPDATA: home, LOCALAPPDATA: home } : mac ? { HOME: home } : { XDG_DATA_HOME: home, XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home }); }
  finally { clear(home); }
}
/** The settings of the person's editor come along as a copy: they say where Blender is, for example. */
function withSettings(home) {
  const [from, to] = win ? [join(process.env.APPDATA ?? '', 'Godot'), 'Godot'] : process.platform === 'darwin' ? [join(homedir(), 'Library/Application Support/Godot'), 'Library/Application Support/Godot'] : [join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'godot'), 'godot'];
  for (const f of existsSync(from) ? readdirSync(from) : []) if (/^editor_settings-.*\.tres$/.test(f)) { mkdirSync(join(home, to), { recursive: true }); copyFileSync(join(from, f), join(home, to, f)); }
}

/** What stands in a lock, or null when it is gone or held for a moment. */
const inLock = lock => { try { return readFileSync(lock, 'utf8'); } catch { return null; } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Takes away a lock nobody works with any more. Only one at a time may, and only that very lock: the next one is somebody's. */
function free(lock, was) {
  const claim = `${lock}.free`;
  try { writeFileSync(claim, '', { flag: 'wx' }); } catch { try { if (Date.now() - statSync(claim).mtimeMs > 10_000) rmSync(claim, { force: true }); } catch { /* it just went */ } return; }
  try { if (inLock(lock) === was) rmSync(lock, { force: true }); } finally { rmSync(claim, { force: true }); }
}
/** One at a time takes in the files of a game: two at once write through each other. */
async function alone(lock, run) {
  const mine = `${process.pid} ${randomUUID()}`;
  let seen = '', still = 0;
  for (let odd = 0; ;) {
    // Windows refuses a file for a moment while another lets go of it
    try { writeFileSync(lock, mine, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST' && ++odd > 10) throw e; }
    const was = inLock(lock);
    let beat = 0;
    try { beat = statSync(lock).mtimeMs; } catch { /* it just went */ }
    still = seen === `${was} ${beat}` ? still + 1 : 0;
    seen = `${was} ${beat}`;
    // whoever works with it touches it every few seconds. One without a sign of life for half a minute is gone, also when its number now belongs to another program
    if (was !== null && ((was && !alive(Number(was.split(' ')[0]))) || still > 150)) free(lock, was);
    await new Promise(r => setTimeout(r, 200));
  }
  const letGo = () => { if (inLock(lock) === mine) rmSync(lock, { force: true }); };
  const beat = setInterval(() => { try { utimesSync(lock, new Date(), new Date()); } catch { /* held for a moment */ } }, 3000);
  process.on('exit', letGo);
  try { return await run(); } finally { clearInterval(beat); process.off('exit', letGo); letGo(); }
}

/** Has Godot take in new files and class names, when something changed. */
export async function ready(root) {
  const own = join(root, '.godot'), mark = join(own, 'play.txt'), taken = print => existsSync(mark) && readFileSync(mark, 'utf8') === print;
  if (taken(printOf(root))) return;
  // before Godot fills it, so that it never lands in a commit
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, '.gitignore'), '*\n');
  await alone(join(own, 'play.lock'), async () => {
    const print = printOf(root);
    if (taken(print)) return; // the one before did it
    const { text, code, late } = await away((home, env) => { withSettings(home); return start(godot(), ['--headless', '--path', root, '--import'], { limit: 600_000, env }); });
    if (late || code) throw Error(`Godot could not take in the files of the game.\n${text.trim().split('\n').slice(-12).join('\n')}`);
    writeFileSync(mark, print);
  });
}

/** Starts the game once with a job for play.gd. `fill` puts something in the empty place to save before it starts, and `keep` looks at what the game left there. */
export async function playOnce(root, job, { limit, most, web = false, size = '1280x720', script = 'play.gd', fill, keep }) {
  return away(async (home, own) => {
    fill?.(home);
    // without a screen there is a stand-in for one on Linux, where nobody's mouse is
    const screen = Boolean(win || process.platform === 'darwin' || process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
    let program = godot(), args = ['--path', root, '--fixed-fps', '60', '--disable-vsync', '--script', isAbsolute(script) ? script : join(fileURLToPath(new URL('.', import.meta.url)), script)];
    if (!job.pictures) args = ['--headless', ...args];
    else {
      args = ['--audio-driver', 'Dummy', '--windowed', '--resolution', size, ...(screen ? ['--position', '-9000,-9000'] : []), ...(web ? ['--rendering-method', 'gl_compatibility'] : []), ...args];
      if (!screen) {
        const stand = onPath(['xvfb-run']);
        if (!stand) throw Error('There is no screen here to draw on. Install xvfb, or run this on a computer with a screen.');
        args = ['-a', '-s', `-screen 0 ${size}x24`, program, ...args]; program = stand;
      }
    }
    const { text, code, late, big } = await start(program, args, { limit, most, env: { ...own, CAIRVIO_PLAY: JSON.stringify({ helper: '', scene: '', seed: 1, turns: [], guardMouse: job.pictures && screen, ...job }) } });
    const { ours, errors } = heard(text), wrong = ours.filter(o => o.kind === 'wrong').map(o => o.what);
    if (big) wrong.push(`It needed more than ${most / 1000} GB of memory and was stopped. Make it lighter.`);
    else if (late) wrong.push(`It took longer than ${limit / 1000} seconds and was stopped.`);
    else if (code && !wrong.length) wrong.push(`Godot stopped with code ${code}.\n${text.trim().split('\n').slice(-12).join('\n')}`);
    keep?.(home);
    return { ours, errors, wrong };
  });
}

/** The folder of a game, and the file in it that helps to play it: `helper` when it is named, or else the first there is. */
export function gameIn(folder, helper) {
  const root = resolve(folder);
  if (!existsSync(join(root, 'project.godot'))) throw Error(`There is no project.godot in ${root}.`);
  const file = helper ?? HELPERS.find(f => existsSync(join(root, f))) ?? '';
  if (file && !existsSync(join(root, file))) throw Error(`There is no ${file} in the game.`);
  return { root, helper: file && `res://${file.replaceAll('\\', '/')}` };
}

/** The scene as text again. A line with # in a shader can have Godot open a file, and that file can hold code; scene.gd refuses it too. */
export function dataOnly(text) {
  let scene;
  try { scene = JSON.parse(text); } catch (e) { throw Error(`The scene is no JSON: ${e.message}`); }
  const walk = v => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    // what goes on is the text that was looked at, so a comment can't hide a word
    if (k === 'code' && typeof x === 'string') v[k] = x.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, ' ');
    if (k === 'code' && (typeof x !== 'string' || /[#"]/.test(x) || /\b(?:while|do)\b/.test(v[k]))) throw Error("This shader can't be used here: no lines with #, no text in quotes, and no while or do.");
    walk(x);
  } };
  walk(scene);
  return JSON.stringify(scene);
}

/** One picture of a scene that is written down as data. It needs no game. Gives back what in the scene couldn't be used. */
export async function picture(file, out, { scans = '', things = {}, size = '1280x720', web = false } = {}) {
  const text = dataOnly(readFileSync(file, 'utf8')), root = place('cairvio-scene-'), scene = join(root, 'scene.json'), slash = f => (f ? resolve(f).replaceAll('\\', '/') : '');
  try {
    writeFileSync(scene, text);
    writeFileSync(join(root, 'project.godot'), 'config_version=5\n\n[rendering]\n\nanti_aliasing/quality/msaa_3d=2\nanti_aliasing/quality/screen_space_aa=1\nlights_and_shadows/directional_shadow/size=4096\nlights_and_shadows/directional_shadow/soft_shadow_filter_quality=3\n');
    rmSync(out, { force: true });
    const { ours, errors, wrong } = await playOnce(root, { pictures: true, scene: slash(scene), out: slash(out), scans: slash(scans), things: Object.fromEntries(Object.entries(things).map(([name, f]) => [name, slash(f)])) }, { limit: 180_000, most: 4000, size, web, script: 'scene.gd' });
    if (wrong.length || !existsSync(out)) throw Error([...wrong, ...errors].join('\n') || 'No picture came out of it.');
    return [...ours.find(o => o.kind === 'scene')?.what.trouble ?? [], ...errors.slice(0, 10)];
  } finally { clear(root); }
}

/** What several times the same play took, as lines to read. The shortest of each frame counts: what else the computer did is no fault of the game. */
export function slow(plays) {
  const out = [];
  plays[0].forEach(({ after }, i) => {
    const all = plays.map(p => p[i]?.times ?? []), n = Math.min(...all.map(t => t.length));
    if (!n) return;
    const times = Array.from({ length: n }, (_, k) => Math.min(...all.map(t => t[k])) / 1000), middle = [...times].sort((a, b) => a - b)[n >> 1];
    const worst = times.map((ms, k) => ({ ms, at: k / 60 })).sort((a, b) => b.ms - a.ms).slice(0, 5), over = times.filter(ms => ms > 4).length;
    out.push(`${after}: a frame takes ${short(middle)} ms, the slowest ${worst.map(w => `${short(w.ms)} (at ${short(w.at)} s)`).join(', ')}.${over ? ` ${over} of ${n} frames took over 4 ms.` : ''}`);
  });
  return out;
}

const USE = 'Use: node play.mjs look <folder> [steps] [--web] [--size 1280x720] [--out folder], or node play.mjs speed <folder> steps [--web], or node play.mjs runs <folder> [--by way,way] [--turn key=1,2] [--times 5] [--most 300] [--from spot] [--each], or node play.mjs who <folder>. All: [--scene res://x.tscn] [--helper play.gd] [--seed 1] [--pad].';
async function main([what, folder, ...rest]) {
  if (what === 'where') { console.log(godot()); return; }
  if (what === 'scene') {
    const o = {}, list = [];
    for (const all = [folder, ...rest]; all.length;) { const x = all.shift(); if (x === '--web') o.web = true; else if (['--scans', '--size', '--things'].includes(x)) o[x.slice(2)] = all.shift(); else list.push(x); }
    if (list.length !== 2 || !list[0] || !existsSync(list[0]) || (o.size && !SIZE.test(o.size))) throw Error('Use: node play.mjs scene scene.json picture.png [--scans folder] [--size 1280x720] [--web].');
    // where each model, surface and sky stands, for a program that keeps them in its own way
    if (o.things) o.things = JSON.parse(readFileSync(o.things, 'utf8'));
    const trouble = await picture(list[0], resolve(list[1]), o);
    console.log([resolve(list[1]), ...trouble.map(t => `- ${t}`)].join('\n'));
    return;
  }
  if (!['look', 'speed', 'runs', 'who'].includes(what) || !folder) throw Error(USE);
  if (process.env.CAIRVIO_HELD) heldBy();
  const o = { turn: [] }, steps = [], known = what === 'look' ? ['web', 'size', 'out'] : what === 'speed' ? ['web'] : what === 'who' ? [] : ['each', 'by', 'turn', 'times', 'most', 'from'];
  for (let i = 0; i < rest.length; i++) {
    const name = /^--(.+)$/.exec(rest[i])?.[1];
    if (!name) { if (what === 'runs' || what === 'who') throw Error(`"${rest[i]}" isn't known here. ${USE}`); steps.push(stepOf(rest[i])); continue; }
    if (![...known, 'scene', 'helper', 'seed', 'pad'].includes(name)) throw Error(`--${name} isn't known here. ${USE}`);
    if (name === 'web' || name === 'each' || name === 'pad') { o[name] = true; continue; }
    const value = rest[++i];
    if (value === undefined) throw Error(`--${name} needs something after it.`);
    if (name === 'turn') o.turn.push(value); else o[name] = value;
  }
  if (what === 'speed' && !steps.length) throw Error('Say what to play, like by:careful:30 or Right:20.');
  if (o.size && !SIZE.test(o.size)) throw Error('--size is like 1280x720.');
  if (o.pad && steps.some(s => s.do === 'click')) throw Error("With --pad there is no mouse. Go to a button with pad-down:0.1 and press it with pad-a:0.1.");
  const { root, helper } = gameIn(folder, o.helper);
  const job = { helper, scene: o.scene ?? '', seed: number(o.seed ?? '1', '--seed', 0, 1e9), pad: Boolean(o.pad) }, lacks = new Set(), missing = ours => ours.forEach(x => { if (x.kind === 'lacks') lacks.add(x.what); });
  if (what === 'runs') {
    if (!helper) throw Error(`To play whole games it needs a helper in the game with func state(game) and func by(game, how): ${HELPERS[0]} or ${HELPERS[1]}. SKILL.md says what goes in it.`);
    const file = helper.slice('res://'.length), code = readFileSync(join(root, file), 'utf8');
    for (const f of ['state', 'by']) if (!new RegExp(`^func ${f}\\(`, 'm').test(code)) throw Error(`${file} has no func ${f}.`);
  }

  await ready(root);
  const own = join(root, '.godot');

  if (what === 'who') {
    const { ours, wrong } = await playOnce(root, { ...job, pictures: false, who: true }, { limit: 60_000 }), who = ours.find(x => x.kind === 'who');
    if (wrong.length || !who) throw Error(wrong[0] ?? 'The game ended by itself before it was over.');
    console.log(JSON.stringify(who.what));
    return;
  }

  if (what === 'look') {
    const out = resolve(o.out ?? join(own, 'play'));
    mkdirSync(out, { recursive: true });
    // an old picture would look like a new one
    for (const f of readdirSync(out)) if (/^\d\d\.png$/.test(f)) rmSync(join(out, f));
    const { ours, errors, wrong } = await playOnce(root, { ...job, pictures: true, out: out.replaceAll('\\', '/'), steps }, { limit: 900_000, web: o.web, size: o.size });
    for (const { kind, what: w } of ours) {
      if (kind === 'picture') console.log(`${w.file}: after ${w.after}${Object.keys(w.state).length ? ` ${JSON.stringify(w.state)}` : ''}${w.empty ? ' (one colour only: nothing shows)' : ''}`);
      if (kind === 'note') console.log(w);
    }
    missing(ours);
    if (lacks.size) { console.log(without([...lacks])); process.exitCode = 1; }
    const seen = ours.filter(o => o.kind === 'picture').length, due = 1 + steps.filter(s => s.do !== 'turn').length;
    if (!wrong.length && seen < due) wrong.push(`The game ended by itself after picture ${seen} of ${due}.`);
    if (errors.length) console.log(`\nErrors in the game:\n${errors.slice(0, 20).join('\n')}`);
    if (wrong.length) throw Error(wrong.join('\n'));
    if (errors.length) process.exitCode = 1;
    return;
  }

  if (what === 'speed') {
    const plays = [], errors = new Set();
    const play = async (more, options) => {
      const got = await playOnce(root, { ...job, steps, ...more }, options), seen = got.ours.filter(x => x.kind === (more.speed === 'time' ? 'times' : 'drawn')).map(x => x.what);
      got.errors.forEach(e => errors.add(e));
      missing(got.ours);
      if (!got.wrong.length && seen.length < 1 + steps.filter(s => s.do !== 'turn').length) got.wrong.push('The game ended by itself halfway.');
      if (got.wrong.length) throw Error([...got.wrong, ...errors].join('\n'));
      return seen;
    };
    for (let i = 0; i < 3; i++) plays.push(await play({ pictures: false, speed: 'time' }, { limit: 300_000 }));
    console.log(`What the game itself works for each frame, without drawing. There are 16 ms for all of it, and a browser is several times slower than this computer:\n${slow(plays).join('\n')}`);
    console.log('\nWhat there is to draw, shadows included. Many draw calls are slow, most of all in a browser:');
    for (const d of await play({ pictures: true, speed: 'draw' }, { limit: 600_000, web: o.web, size: '640x360' })) console.log(`${d.after}: ${d.calls} draw calls, ${d.triangles} triangles. Of these ${d.parts.sort((a, b) => b.calls - a.calls).slice(0, 5).map(p => `${p.name} ${p.calls} and ${p.triangles}`).join(', ') || 'no part stands out'}.`);
    if (lacks.size) { console.log(without([...lacks])); process.exitCode = 1; }
    if (errors.size) { console.log(`\nErrors in the game:\n${[...errors].slice(0, 20).join('\n')}`); process.exitCode = 1; }
    return;
  }

  const times = number(o.times ?? '5', '--times', 1, 200), most = number(o.most ?? '300', '--most', 1, 7200);
  if (!Number.isInteger(times)) throw Error('--times is a whole number.');
  const groups = (o.by ?? '').split(',').flatMap(by => mixes(o.turn).map(turns => ({ by, turns, runs: [] })));
  const all = groups.flatMap(g => Array.from({ length: times }, (_, i) => ({ g, seed: job.seed + i })));
  if (all.length > 1000) throw Error(`That is ${all.length} games. At most 1000 at once.`);
  const from = Date.now(), errors = new Set(), wrong = [];
  await Promise.all(Array.from({ length: Math.min(all.length, Math.max(1, availableParallelism() - 1), 12) }, async () => {
    for (let one; !wrong.length && (one = all.shift());) {
      const got = await playOnce(root, { ...job, pictures: false, by: one.g.by, turns: one.g.turns, seed: one.seed, most, from: o.from ?? '' }, { limit: 300_000 });
      got.errors.forEach(e => errors.add(e));
      missing(got.ours);
      const run = got.ours.find(x => x.kind === 'run');
      if (got.wrong.length || !run) wrong.push(...(got.wrong.length ? got.wrong : ['A game ended by itself before it was over.']));
      else {
        one.g.runs.push(run.what);
        // for a program that shows the rounds while they come in
        if (o.each) console.log(`@round ${JSON.stringify({ by: one.g.by, turns: Object.fromEntries(one.g.turns), seed: one.seed, ...run.what })}`);
      }
    }
  }));
  if (wrong.length) throw Error([wrong[0], ...errors].join('\n'));
  const count = groups.length * times, played = groups.flatMap(g => g.runs).reduce((n, r) => n + r.seconds, 0);
  console.log(`${count} games, ${Math.round(played)} seconds of play in ${((Date.now() - from) / 1000).toFixed(1)}. Three numbers are the lowest, the middle and the highest.`);
  for (const g of groups) console.log(`${[g.by, ...g.turns.map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(', ') || 'played'}: ${sum(g.runs)}`);
  if (times > 1 && groups.every(g => new Set(g.runs.map(r => JSON.stringify(r))).size === 1)) console.log('Every time was the same: nothing in this game goes by chance, so --times 1 is enough.');
  if (lacks.size) { console.log(without([...lacks])); process.exitCode = 1; } else if (o.pad) console.log('All of it was played over a controller, as far as Cairvio can stand in for a real one.');
  if (errors.size) { console.log(`\nErrors in the game:\n${[...errors].slice(0, 20).join('\n')}`); process.exitCode = 1; }
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
