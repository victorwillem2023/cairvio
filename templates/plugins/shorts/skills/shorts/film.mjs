#!/usr/bin/env node
// Films an app that runs on this computer, scene by scene, for a tall video of 1080 x 1920:
//   node film.mjs film <short.mjs> [scene ...] [--draft] [--bare]   each scene, or only those named, to made/<scene>.mp4
//   node film.mjs join <short.mjs> [--draft] [--bare]               the scenes of the short after each other
//   node film.mjs look <short.mjs> [scene ...] [--draft] [--bare]   a sheet of pictures, and what stands still or jumps
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { localUrl, openPage } from './browser.mjs';
import { endsWithUs, goesWithUs, win } from './leave.mjs';
import { lookOf, stageOf } from './stage.mjs';

const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/, WIDTHS = [360, 432, 540];
const BT = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];

/** What a short.mjs holds, checked, so a mistake is said before anything is filmed. */
export function planOf(plan, folder = '.') {
  if (!plan || typeof plan !== 'object') throw Error('short.mjs has to export default { url, scenes, short }.');
  const { scenes, short = [], openings = [], width = 432, outside = [], night = false, phone = true, before = null } = plan;
  localUrl(plan.url); lookOf(plan.look);
  if (!WIDTHS.includes(width)) throw Error(`width is ${WIDTHS.join(', ')}: how wide the app thinks its screen is.`);
  if (!scenes || !Object.keys(scenes).length) throw Error('There are no scenes.');
  for (const [n, f] of Object.entries(scenes)) if (!NAME.test(n) || typeof f !== 'function') throw Error(`The scene "${n}" has to be a function, with a name of small letters, digits and hyphens.`);
  for (const n of [...short, ...openings]) if (!Object.hasOwn(scenes, n)) throw Error(`There is no scene "${n}".`);
  if (!NAME.test(plan.name ?? '')) throw Error('name is the name of the video, in small letters, digits and hyphens.');
  if (Object.hasOwn(scenes, plan.name)) throw Error('A scene can\'t have the name of the video.');
  return { url: plan.url, name: plan.name, look: plan.look, font: plan.font ? resolve(folder, plan.font) : null, scenes, short, openings, width, outside, night, phone, before };
}

const tool = (name, args, input) => {
  const child = endsWithUs(spawn(name, args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true, detached: !win }));
  let out = '', err = '';
  child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; });
  const done = new Promise((ok, fail) => {
    child.once('error', e => fail(e.code === 'ENOENT' ? Error(`${name} was not found. Install FFmpeg first.`) : e));
    child.once('close', code => (code ? fail(Error(`${name} stopped: ${err.trim().split('\n').at(-1)}`)) : ok({ out, err })));
  });
  done.catch(() => {});
  return { child, done };
};

/** Films one scene. It only takes the place of an older film when it went well. */
async function shoot(plan, name, file, { draft, bare }) {
  const fps = draft ? 12 : 60, notes = [], note = line => notes.push(line), part = `${file}.part.mp4`, forget = goesWithUs(part);
  const { child, done } = tool('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-vf', `scale=${draft ? '540:960' : '1080:1920'}:in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p`, '-c:v', 'libx264', '-preset', 'fast', '-crf', draft ? '24' : '15', '-g', String(fps), '-video_track_timescale', '15360', ...BT, part], true);
  child.stdin.on('error', () => {}); // the end of ffmpeg says more
  let page, told;
  try {
    page = await openPage({ width: plan.width, height: plan.width * 16 / 9, scale: (draft ? 540 : 1080) / plan.width, night: plan.night, phone: plan.phone, outside: plan.outside, notice: note });
    const keep = async picture => { if (child.exitCode !== null) await done; if (!child.stdin.write(picture)) await Promise.race([new Promise(ok => child.stdin.once('drain', ok)), done]); };
    const stage = await stageOf(page, { ...plan, fps, words: !bare, keep, note, save: (n, png) => { if (!NAME.test(n)) throw Error('A picture has a name of small letters, digits and hyphens.'); const at = join(dirname(file), `${n}.png`); writeFileSync(at, png); note(`The picture ${at}`); } });
    await plan.before?.(stage.s);
    await plan.scenes[name](stage.s);
    told = await stage.end();
    if (!told.long && told.pictures) { child.stdin.destroy(); await done.catch(() => {}); rmSync(part, { force: true }); return { name, ...told, notes }; }
    if (!told.long) throw Error('Nothing was filmed. Use film(), point(), click() or type().');
    child.stdin.end(); await done;
    renameSync(part, file);
    return { name, ...told, notes };
  } catch (e) {
    child.stdin.destroy(); await done.catch(() => {}); rmSync(part, { force: true });
    throw Object.assign(e, { notes });
  } finally { forget(); await page?.close(); }
}

/** Three at the same time: more makes each slower on most computers. */
async function several(list, work, most = 3) {
  const todo = [...list], out = [];
  await Promise.all(Array.from({ length: Math.min(most, todo.length) }, async () => { while (todo.length) out.push(await work(todo.shift())); }));
  return out;
}

const about = async file => { const { streams: [v], format } = JSON.parse((await tool('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file]).done).out); return { width: v.width, height: v.height, long: Number(format.duration) }; };

/** Where nothing moves for longer than 0.7 s, and where the picture jumps within one scene, in seconds. */
export function flawsOf(said) {
  const stills = [], jumps = [];
  let from = null;
  for (const line of said.split('\n')) {
    const a = /freeze_start: ([\d.]+)/.exec(line), b = /freeze_duration: ([\d.]+)/.exec(line), c = /Parsed_showinfo.*pts_time:([\d.]+)/.exec(line);
    if (a) { from = Number(a[1]); stills.push([from, null]); }
    if (b && stills.length) stills.at(-1)[1] = Number(b[1]);
    if (c) jumps.push(Number(c[1]));
  }
  // a swipe changes much in three pictures or more after each other; a flash is one jump in and one out
  const runs = [];
  for (const t of jumps) if (runs.length && t - runs.at(-1).at(-1) < .1) runs.at(-1).push(t); else runs.push([t]);
  return { stills, jumps: runs.filter(r => r.length < 3).map(r => r[0]), rushes: runs.filter(r => r.length > 2).map(r => [r[0], r.at(-1) - r[0]]) };
}
const flaws = async file => {
  const [a, b] = await Promise.all(['freezedetect=n=0.0002:d=0.7', "select='gt(scene,0.3)',showinfo"].map(f => tool('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vf', f, '-an', '-f', 'null', '-']).done));
  return flawsOf(`${a.err}\n${b.err}`);
};

async function main([what, script, ...rest]) {
  const flags = rest.filter(a => a.startsWith('--')), names = rest.filter(a => !a.startsWith('--')), draft = flags.includes('--draft'), bare = flags.includes('--bare');
  if (!['film', 'join', 'look'].includes(what) || !script || flags.some(f => !['--draft', '--bare'].includes(f))) throw Error('Use: node film.mjs film|join|look <short.mjs> [scene ...] [--draft] [--bare]');
  const at = resolve(script), folder = dirname(at);
  if (!existsSync(at)) throw Error(`There is no ${at}.`);
  const plan = planOf((await import(pathToFileURL(at).href)).default, folder), made = join(folder, 'made');
  for (const n of names) if (!Object.hasOwn(plan.scenes, n)) throw Error(`There is no scene "${n}". There are ${Object.keys(plan.scenes).join(', ')}.`);
  mkdirSync(made, { recursive: true });
  const end = `${bare ? '.bare' : ''}${draft ? '.draft' : ''}`, fileOf = n => join(made, `${n}${end}.mp4`), wordsOf = n => join(made, `${n}${end}.json`);
  const ready = list => { const none = list.filter(n => !existsSync(fileOf(n)) || !existsSync(wordsOf(n))); if (none.length) throw Error(`Film these first: ${none.join(', ')}.`); };

  if (what === 'film') {
    const list = [...new Set(names.length ? names : [...plan.openings, ...plan.short])];
    if (!list.length) throw Error('Name a scene, or put them in short.');
    let failed = false;
    await several(list, async n => {
      try {
        const r = await shoot(plan, n, fileOf(n), { draft, bare });
        if (r.long) writeFileSync(wordsOf(n), JSON.stringify({ long: r.long, said: r.said }));
        console.log([r.long ? `${n}: ${r.long.toFixed(1)} s, ${fileOf(n)}` : `${n}: only pictures`, ...r.notes.map(l => `  Note: ${l}`)].join('\n'));
      } catch (e) { failed = true; console.error([`${n}: not filmed. ${e.message}`, ...(e.notes ?? []).map(l => `  Note: ${l}`)].join('\n')); }
    });
    if (failed) process.exitCode = 1;
    return;
  }
  if (what === 'join') {
    if (!plan.short.length) throw Error('short has no scenes yet.');
    ready(plan.short);
    const list = join(made, `.${plan.name}${end}.txt`), out = fileOf(plan.name), part = `${out}.part.mp4`, forget = [goesWithUs(list), goesWithUs(part)];
    writeFileSync(list, plan.short.map(n => `file '${basename(fileOf(n))}'`).join('\n'));
    try { await tool('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', ...BT, '-movflags', '+faststart', part]).done; renameSync(part, out); }
    finally { rmSync(list, { force: true }); rmSync(part, { force: true }); forget.forEach(f => f()); }
    let from = 0;
    const said = plan.short.flatMap(n => { const w = JSON.parse(readFileSync(wordsOf(n), 'utf8')), here = w.said.map(x => ({ text: x.text, from: from + x.from, to: from + x.to })); from += w.long; return here; }), { width, height, long } = await about(out);
    writeFileSync(wordsOf(plan.name), JSON.stringify({ long, said }));
    writeFileSync(join(made, `${plan.name}${end}.txt`), `${said.map(x => `${x.from.toFixed(1)} to ${x.to.toFixed(1)} s: ${x.text}`).join('\n')}\n`);
    console.log(`${out}: ${long.toFixed(1)} s, ${width} x ${height}, no sound`);
    return;
  }
  const list = names.length ? names : [plan.name, ...plan.short];
  ready(list);
  await several(list, async n => {
    const file = fileOf(n), { long } = await about(file), whole = n === plan.name, lines = [];
    if (whole || names.length) {
      const every = Math.max(whole ? 1 : .5, long / 32), many = Math.max(1, Math.ceil(long / every)), across = Math.min(8, many), sheet = join(made, `${n}${end}.jpg`);
      await tool('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `fps=1/${every}:round=up,scale=216:-2,tile=${across}x${Math.ceil(many / across)}:padding=4`, '-frames:v', '1', '-update', '1', sheet]).done;
      lines.push(`${n}: ${long.toFixed(1)} s, a picture every ${every.toFixed(1)} s in ${sheet}`);
    }
    if (!whole) { // between scenes a jump is a cut, so each scene is looked at by itself
      const f = await flaws(file);
      for (const [from, for_] of f.stills) lines.push(`${n}: nothing moves from ${from.toFixed(1)} s, for ${(for_ ?? long - from).toFixed(1)} s`);
      for (const t of f.jumps) lines.push(`${n}: the picture jumps at ${t.toFixed(1)} s`);
      for (const [from, for_] of f.rushes) lines.push(`${n}: much changes from ${from.toFixed(1)} s, for ${for_.toFixed(1)} s. Right for a swipe, and else it flickers`);
    }
    if (lines.length) console.log(lines.join('\n'));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
