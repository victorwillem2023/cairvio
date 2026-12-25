#!/usr/bin/env node
// The same moments of a Godot game again, and what looks different since: compared by this script, so nobody has to find it by eye.
//   node again.mjs keep <folder with project.godot> Right:2 go:300 by:careful:3 [--name jump] [--web] [--size 1280x720] [--seed 1]
//   node again.mjs check <folder with project.godot> [--name jump]
// `keep` plays the moments twice and keeps them in the game's own .godot folder, outside git. What differs between those two goes by
// chance (particles, noise), so `check` leaves that out and says how much it was. `keep` without moments plays the kept ones anew.
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { version } from './film.mjs';
import { HELPERS, playOnce, ready, SIZE, stepOf } from './play.mjs';

/** So much may a colour differ (of 255) before it counts, and so many dots before a moment is called different. */
const COLOUR = 8, DOTS = 12;
/** Chance lands on another spot each time. So the square it was seen in, this many dots wide, counts as chance, with the squares around it. */
const SQUARE = 32;

/** The dots of a picture as Godot saves it: 8 bits, RGB or RGBA, not interlaced. */
export function dotsOf(png) {
  if (png.readUInt32BE(0) !== 0x89504e47) throw Error('This is no PNG.');
  let at = 8, head;
  const parts = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at), kind = png.toString('latin1', at + 4, at + 8), data = png.subarray(at + 8, at + 8 + size);
    if (kind === 'IHDR') head = data;
    if (kind === 'IDAT') parts.push(data);
    at += size + 12;
  }
  const width = head.readUInt32BE(0), height = head.readUInt32BE(4), each = { 2: 3, 6: 4 }[head[9]];
  if (head[8] !== 8 || !each || head[12]) throw Error('This kind of PNG is not read here.');
  const raw = inflateSync(Buffer.concat(parts)), row = width * each, out = new Uint8Array(width * height * 3), line = new Uint8Array(row), above = new Uint8Array(row);
  for (let y = 0; y < height; y++) {
    const from = y * (row + 1), how = raw[from];
    for (let x = 0; x < row; x++) {
      const left = x >= each ? line[x - each] : 0, up = above[x], corner = x >= each ? above[x - each] : 0;
      let add = 0;
      if (how === 1) add = left;
      else if (how === 2) add = up;
      else if (how === 3) add = (left + up) >> 1;
      else if (how === 4) { const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); add = a <= b && a <= c ? left : b <= c ? up : corner; }
      line[x] = raw[from + 1 + x] + add;
    }
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) out[(y * width + x) * 3 + c] = line[x * each + c];
    above.set(line);
  }
  return { width, height, dots: out };
}

export function pngOf({ width, height, dots }) {
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) raw.set(dots.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  const part = (kind, data) => { const out = Buffer.alloc(data.length + 12); out.writeUInt32BE(data.length, 0); out.write(kind, 4, 'latin1'); data.copy(out, 8); out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}

const apart = (a, b, i) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > COLOUR;

/** What is different in `now` against `before`. `pairs`: the same moment played twice, without a change in between. Where those two differ, chance decides. */
export function compare(before, now, pairs) {
  const { width, height } = before;
  for (const o of [now, ...pairs.flat()]) if (o.width !== width || o.height !== height) return { size: `${o.width}x${o.height} instead of ${width}x${height}` };
  const across = Math.ceil(width / SQUARE), loose = new Set(), shown = new Uint8Array(before.dots.length);
  for (const [a, b] of pairs) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (apart(a.dots, b.dots, (y * width + x) * 3)) loose.add((y / SQUARE | 0) * across + (x / SQUARE | 0));
  const chance = new Set([...loose].flatMap(s => [-1, 0, 1].flatMap(up => [-1, 0, 1].filter(side => (s % across) + side >= 0 && (s % across) + side < across).map(side => s + up * across + side))));
  let changed = 0, left = 0, x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, grey = (now.dots[i * 3] + now.dots[i * 3 + 1] + now.dots[i * 3 + 2]) / 9;
    let colour = [grey, grey, grey];
    if (chance.has((y / SQUARE | 0) * across + (x / SQUARE | 0))) { left++; colour = [grey, grey, grey + 90]; }
    else if (apart(before.dots, now.dots, i * 3)) {
      changed++; colour = [255, 60 + grey, 60];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    shown.set(colour, i * 3);
  }
  const all = width * height;
  return { changed, part: changed / all, chance: left / all, where: changed ? [x0 / width, y0 / height, (x1 + 1) / width, (y1 + 1) / height] : null, shown: { width, height, dots: shown } };
}

const percent = part => (part > 0 && part < 0.001 ? 'under 0.1%' : `${Math.round(part * 1000) / 10}%`);
const place = ([x0, y0, x1, y1]) => {
  if (x1 - x0 > 0.7 && y1 - y0 > 0.7) return 'all over the picture';
  const third = (n, names) => names[Math.min(2, Math.floor(n * 3))], x = third((x0 + x1) / 2, ['left', 'middle', 'right']), y = third((y0 + y1) / 2, ['top', 'middle', 'bottom']);
  return `${x === y ? 'in the middle' : `${y} ${x}`}, from ${x0.toFixed(2)},${y0.toFixed(2)} to ${x1.toFixed(2)},${y1.toFixed(2)}`;
};
/** The numbers of the game that are different, and those that go by chance. */
export function numbers(before, now, pairs) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), keys = [...new Set([before, now].flatMap(Object.keys))];
  const byChance = keys.filter(k => pairs.some(([a, b]) => !same(a[k], b[k])));
  return { changed: keys.filter(k => !byChance.includes(k) && !same(before[k], now[k])).map(k => `${k} ${JSON.stringify(before[k]) ?? 'was not there'} is now ${JSON.stringify(now[k]) ?? 'gone'}`), byChance };
}

/** Plays the moments once. Answers what stood in the game at each, and whether every frame was drawn on the way. */
async function play(root, kept, out) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const helper = HELPERS.find(f => existsSync(join(root, f)));
  const { ours, errors, wrong } = await playOnce(root, { helper: helper ? `res://${helper}` : '', seed: kept.seed, pictures: true, again: true, draw: kept.draw, out: out.replaceAll('\\', '/'), steps: kept.steps.map(stepOf) }, { limit: 900_000, web: kept.web, size: kept.size });
  const seen = ours.filter(o => o.kind === 'picture').map(o => o.what), due = 1 + kept.steps.filter(s => !s.startsWith('turn:')).length;
  if (!wrong.length && seen.length < due) wrong.push(`The game ended by itself after picture ${seen.length} of ${due}.`);
  if (wrong.length) throw Error([...wrong, ...errors.slice(0, 20)].join('\n'));
  return { seen: seen.map(({ after, file, state, draw }) => ({ after, file: basename(file), state, draw })), errors };
}

const USE = 'Use: node again.mjs keep <folder> [steps like Right:2 go:300] [--name word] [--web] [--size 1280x720] [--seed 1], or node again.mjs check <folder> [--name word].';
async function main([what, folder, ...rest]) {
  if (!['keep', 'check'].includes(what) || !folder) throw Error(USE);
  const root = resolve(folder), o = { name: 'moment' }, steps = [];
  if (!existsSync(join(root, 'project.godot'))) throw Error(`There is no project.godot in ${root}.`);
  while (rest.length) {
    const x = rest.shift();
    if (what === 'keep' && x === '--web') o.web = true;
    else if (x === '--name' || (what === 'keep' && ['--size', '--seed'].includes(x))) o[x.slice(2)] = rest.shift();
    else if (what === 'keep' && !x.startsWith('--')) { stepOf(x); steps.push(x); } else throw Error(`"${x}" isn't known here. ${USE}`);
  }
  if (!/^[\w-]{1,40}$/.test(o.name ?? '')) throw Error('--name is one word of letters, numbers and dashes.');
  if (o.size !== undefined && !SIZE.test(o.size)) throw Error('--size is like 1280x720.');
  if (o.seed !== undefined && !/^\d{1,9}$/.test(o.seed)) throw Error('--seed is a whole number.');
  const at = join(root, '.godot', 'again', o.name), file = join(at, 'kept.json'), was = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const names = new Set();
  const heard = list => { for (const e of list) names.add(e); };
  const errorsLast = () => { if (names.size) { console.log(`\nErrors in the game:\n${[...names].slice(0, 20).join('\n')}`); process.exitCode = 1; } };

  if (what === 'keep') {
    if (!steps.length && !was) throw Error(`Say which moments to keep, like Right:2 or go:300. ${USE}`);
    const kept = { steps: steps.length ? steps : was.steps, web: o.web ?? (steps.length ? false : was.web), size: o.size ?? (steps.length ? '1280x720' : was.size), seed: Number(o.seed ?? (steps.length ? 1 : was.seed)), godot: version() };
    await ready(root);
    rmSync(file, { force: true }); // half a new one next to an old one would compare what doesn't belong together
    const first = await play(root, kept, join(at, 'before'));
    kept.draw = first.seen[0].draw;
    const second = await play(root, kept, join(at, 'twice'));
    heard([...first.errors, ...second.errors]);
    writeFileSync(file, JSON.stringify({ ...kept, before: first.seen, twice: second.seen }, null, 1));
    console.log(`Kept ${first.seen.length} moments as "${o.name}". After a change: node again.mjs check <folder>${o.name === 'moment' ? '' : ` --name ${o.name}`}`);
    first.seen.forEach((m, i) => {
      const [a, b] = ['before', 'twice'].map(d => dotsOf(readFileSync(join(at, d, m.file)))), { chance = 1 } = compare(a, a, [[a, b]]), { byChance } = numbers(m.state, m.state, [[m.state, second.seen[i].state]]);
      const loose = [chance ? `${percent(chance)} of the picture` : '', byChance.join(', ')].filter(Boolean).join(' and ');
      console.log(`${join(at, 'before', m.file)}: after ${m.after}${loose ? `. ${loose} came out otherwise the second time, so that is left out` : ''}`);
    });
    return errorsLast();
  }

  if (!was) throw Error(`Nothing is kept as "${o.name}". Keep the moments first, before the change. ${USE}`);
  await ready(root);
  const { seen, errors } = await play(root, was, join(at, 'now'));
  heard(errors);
  if (was.godot !== version()) console.log(`These were kept with Godot ${was.godot} and played now with ${version()}, which can draw differently by itself.`);
  const picture = (d, m) => dotsOf(readFileSync(join(at, d, m.file)));
  const against = more => seen.map((m, i) => ({
    ...compare(picture('before', m), picture('now', m), [[picture('before', m), picture('twice', m)], ...(more ? [[picture('now', m), picture('now-twice', m)]] : [])]),
    ...{ n: numbers(was.before[i].state, m.state, [[was.before[i].state, was.twice[i].state], ...(more ? [[m.state, more[i].state]] : [])]) },
  }));
  const looksOf = r => (r.size ? `the picture is ${r.size}` : r.changed >= DOTS ? `${percent(r.part)} looks different, ${place(r.where)}` : '');
  let all = against();
  // what is new in the game can go by chance as well, so a difference has to hold when it is played once more
  if (all.some(r => looksOf(r) || r.n.changed.length)) all = against((await play(root, was, join(at, 'now-twice'))).seen);
  let different = 0;
  mkdirSync(join(at, 'different'), { recursive: true });
  seen.forEach((m, i) => {
    const r = all[i], looks = looksOf(r), shown = join(at, 'different', m.file);
    rmSync(shown, { force: true });
    if (looks && r.shown) writeFileSync(shown, pngOf(r.shown));
    if (looks || r.n.changed.length) different++;
    const left = [r.chance ? `${percent(r.chance)} of the picture` : '', ...r.n.byChance].filter(Boolean).join(', ');
    console.log(`After ${m.after}: ${[looks, ...r.n.changed].filter(Boolean).join('; ') || 'the same'}.${left ? ` Not compared, because it goes by chance: ${left}.` : ''}${looks ? `\n  before ${join(at, 'before', m.file)}\n  now ${join(at, 'now', m.file)}${r.shown ? `\n  what changed, in red ${shown}` : ''}` : ''}`);
  });
  console.log(different ? `${different} of ${seen.length} moments are different.` : `All ${seen.length} moments are the same, as far as they were compared.`);
  errorsLast();
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
