#!/usr/bin/env node
// Looks at a map of Tiled (.tmj): node level.mjs check map.tmj, or node level.mjs draw map.tmj map.png. It never changes the map.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** Tiled keeps in the highest bits of a number how the tile is turned. */
const PLAIN = 0x0fffffff;
const json = file => { try { return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw Error(`${file} can't be read: ${e.message}`); } };

/** The map with its tile sheets, and everything that is wrong with it. */
export function readLevel(file) {
  const map = json(file), wrong = [];
  const { width: w, height: h } = map;
  if (![w, h, map.tilewidth, map.tileheight].every(n => Number.isInteger(n) && n > 0)) throw Error('The map needs width, height, tilewidth and tileheight, as whole numbers above 0.');
  if (map.infinite || (map.orientation ?? 'orthogonal') !== 'orthogonal') throw Error('Only a map with straight tiles and a fixed size can be read here.');
  const sheets = (map.tilesets ?? []).map(t => {
    if (!t.source) return { ...t, folder: dirname(file) };
    const at = resolve(dirname(file), t.source);
    if (!/\.(?:tsj|json)$/i.test(at)) throw Error(`${t.source} is in the older XML form. Save it as .tsj in Tiled.`);
    return { ...json(at), firstgid: t.firstgid, folder: dirname(at) };
  }).sort((a, b) => b.firstgid - a.firstgid);
  const tiles = [], points = [];
  const walk = (list, dx = 0, dy = 0, seen = true) => { for (const l of list ?? []) {
    const x = dx + (l.offsetx ?? 0), y = dy + (l.offsety ?? 0), shown = seen && l.visible !== false;
    if (l.type === 'group') walk(l.layers, x, y, shown);
    // an object that is a tile stands above its place, and the others hang below it
    else if (l.type === 'objectgroup') points.push(...(l.objects ?? []).map(o => ({ name: o.name, x: Math.floor((o.x + x) / map.tilewidth), y: Math.floor((o.y + y - (o.gid ? 1 : 0)) / map.tileheight) })));
    else if (l.type === 'tilelayer') {
      if (!Array.isArray(l.data)) wrong.push(`Layer "${l.name}" is packed. In Tiled set Tile Layer Format to CSV.`);
      else if (l.data.length !== w * h) wrong.push(`Layer "${l.name}" has ${l.data.length} tiles, and ${w} by ${h} needs ${w * h}.`);
      else tiles.push({ ...l, shown });
    }
  } };
  walk(map.layers);
  const sheetOf = n => sheets.find(s => n >= s.firstgid && n < s.firstgid + (s.tilecount ?? Infinity));
  for (const l of tiles) {
    const odd = l.data.findIndex(n => (n & PLAIN) !== 0 && !sheetOf(n & PLAIN));
    if (odd >= 0) wrong.push(`Layer "${l.name}" uses tile ${l.data[odd] & PLAIN} at ${odd % w}, ${Math.floor(odd / w)}, and no tile sheet has it.`);
  }
  if (!tiles.length && !wrong.length) wrong.push('The map has no tile layer.');
  const solid = new Set(sheets.flatMap(s => (s.tiles ?? []).filter(t => t.properties?.some(p => p.name === 'solid' && p.value === true)).map(t => s.firstgid + t.id)));
  // also in a hidden layer: that is where walls nobody should see are kept
  const blocked = Array.from({ length: w * h }, (_, i) => tiles.some(l => solid.has(l.data[i] & PLAIN)));
  return { map, w, h, tiles, points, sheets, sheetOf, solid, blocked, wrong };
}

/** The places that can be reached on foot from one place, in four directions. */
export function reached({ w, h, blocked }, from) {
  const seen = new Uint8Array(w * h), next = [from.y * w + from.x];
  seen[next[0]] = 1;
  while (next.length) {
    const i = next.pop(), x = i % w;
    for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (n >= 0 && n < w * h && !seen[n] && !blocked[n]) { seen[n] = 1; next.push(n); }
  }
  return seen;
}

export function check(level) {
  const { w, h, points, solid, blocked, wrong } = level, said = [...wrong], good = [];
  if (!wrong.length) good.push(`${w} by ${h}, ${level.tiles.length} tile layer${level.tiles.length === 1 ? '' : 's'}, ${blocked.filter(b => !b).length} places to walk on.`);
  if (!solid.size) said.push('No tile has the property "solid", so nothing stops the player.');
  const out = points.filter(p => p.x < 0 || p.y < 0 || p.x >= w || p.y >= h);
  for (const p of out) said.push(`"${p.name}" is outside the map.`);
  const [start, ...more] = points.filter(p => p.name === 'start'), exits = points.filter(p => p.name === 'exit');
  if (!start) said.push('There is no object named "start".');
  if (more.length) said.push('There is more than one "start"; the first one counts.');
  if (!exits.length) said.push('There is no object named "exit".');
  for (const p of [start, ...exits]) if (p && !out.includes(p) && blocked[p.y * w + p.x]) said.push(`"${p.name}" is inside something solid, at ${p.x}, ${p.y}.`);
  if (!wrong.length && start && !out.includes(start)) {
    const seen = reached(level, start);
    for (const p of exits) if (!out.includes(p)) (seen[p.y * w + p.x] ? good : said).push(`The exit at ${p.x}, ${p.y} can${seen[p.y * w + p.x] ? '' : '’t'} be reached from the start.`);
    const cut = blocked.filter((b, i) => !b && !seen[i]).length;
    if (cut) good.push(`${cut} open place${cut === 1 ? '' : 's'} can’t be reached from the start.`);
  }
  return { good, wrong: said };
}

/** A PNG as colours, four numbers for each pixel. Only the ordinary kinds, of 8 bits. */
export function readPng(file) {
  const b = readFileSync(file);
  if (b.toString('latin1', 1, 4) !== 'PNG') throw Error(`${file} is no PNG.`);
  let at = 8, head, colours, clear; const parts = [];
  while (at < b.length) {
    const size = b.readUInt32BE(at), kind = b.toString('latin1', at + 4, at + 8), data = b.subarray(at + 8, at + 8 + size);
    if (kind === 'IHDR') head = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), bits: data[8], type: data[9], woven: data[12] };
    else if (kind === 'PLTE') colours = data; else if (kind === 'tRNS') clear = data; else if (kind === 'IDAT') parts.push(data);
    at += size + 12;
  }
  const each = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[head.type];
  if (head.bits !== 8 || head.woven || !each) throw Error(`${file} is a rare kind of PNG. Save it again as an ordinary one, of 8 bits.`);
  const raw = inflateSync(Buffer.concat(parts)), row = head.w * each, out = Buffer.alloc(head.w * head.h * 4), now = Buffer.alloc(row * head.h);
  for (let y = 0; y < head.h; y++) {
    const how = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const i = y * row + x, left = x >= each ? now[i - each] : 0, up = y ? now[i - row] : 0, both = x >= each && y ? now[i - row - each] : 0;
      const p = left + up - both, a = Math.abs(p - left), c = Math.abs(p - up), d = Math.abs(p - both);
      now[i] = raw[y * (row + 1) + 1 + x] + [0, left, up, (left + up) >> 1, a <= c && a <= d ? left : c <= d ? up : both][how];
    }
  }
  for (let i = 0; i < head.w * head.h; i++) {
    const p = now.subarray(i * each, i * each + each);
    const [r, g, bl, al] = head.type === 6 ? p : head.type === 2 ? [...p, 255] : head.type === 3 ? [...colours.subarray(p[0] * 3, p[0] * 3 + 3), clear?.[p[0]] ?? 255] : [p[0], p[0], p[0], p[1] ?? 255];
    out.set([r, g, bl, al], i * 4);
  }
  return { w: head.w, h: head.h, pixels: out };
}

export function writePng(file, { w, h, pixels }) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) pixels.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const part = (kind, data) => { const body = Buffer.concat([Buffer.from(kind, 'latin1'), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  writeFileSync(file, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]));
}

/** The map as a picture, with the start in green and the exit in red. */
export function draw(level) {
  const { map: { tilewidth: tw, tileheight: th }, w, h, tiles, points, sheetOf } = level, W = w * tw, H = h * th;
  if (W * H > 64e6) throw Error('This map is too large for one picture.');
  const pixels = Buffer.alloc(W * H * 4), pictures = new Map();
  const put = (x, y, [r, g, b, a]) => {
    if (x < 0 || y < 0 || x >= W || y >= H || !a) return;
    const i = (y * W + x) * 4, k = a / 255;
    pixels[i] += (r - pixels[i]) * k; pixels[i + 1] += (g - pixels[i + 1]) * k; pixels[i + 2] += (b - pixels[i + 2]) * k; pixels[i + 3] = Math.max(pixels[i + 3], a);
  };
  for (const l of tiles) if (l.shown) l.data.forEach((n, i) => {
    const id = n & PLAIN, s = id && sheetOf(id);
    if (!s) return;
    if (!s.image) throw Error(`The tile sheet "${s.name}" has no picture of its own.`);
    if (!pictures.has(s)) pictures.set(s, readPng(resolve(s.folder, s.image)));
    const pic = pictures.get(s), sw = s.tilewidth ?? tw, sh = s.tileheight ?? th, gap = s.spacing ?? 0, edge = s.margin ?? 0;
    const across = s.columns || Math.floor((pic.w - 2 * edge + gap) / (sw + gap)), at = id - s.firstgid;
    const sx = edge + (at % across) * (sw + gap), sy = edge + Math.floor(at / across) * (sh + gap), x0 = (i % w) * tw, [flipX, flipY, swap] = [n & 0x80000000, n & 0x40000000, n & 0x20000000];
    const [wide, high] = swap ? [sh, sw] : [sw, sh], y0 = (Math.floor(i / w) + 1) * th - high;
    for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
      let u = flipX ? wide - 1 - x : x, v = flipY ? high - 1 - y : y;
      if (swap) [u, v] = [v, u];
      const from = ((sy + v) * pic.w + sx + u) * 4;
      if (sx + u < pic.w && from < pic.pixels.length) put(x0 + x, y0 + y, pic.pixels.subarray(from, from + 4));
    }
  });
  for (const p of points) if (p.name === 'start' || p.name === 'exit') for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) if (x < 2 || y < 2 || x >= tw - 2 || y >= th - 2) put(p.x * tw + x, p.y * th + y, p.name === 'start' ? [40, 220, 90, 255] : [235, 60, 60, 255]);
  return { w: W, h: H, pixels };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [what, file, to] = process.argv.slice(2);
  try {
    if (!file || !(what === 'check' || (what === 'draw' && to?.endsWith('.png')))) throw Error('Use it like this: node level.mjs check map.tmj, or node level.mjs draw map.tmj map.png');
    const level = readLevel(resolve(file));
    if (what === 'draw') { writePng(to, draw(level)); console.log(`Made ${to}. Green is the start, red the exit.`); }
    const { good, wrong } = check(level);
    for (const s of good) console.log(s);
    for (const s of wrong) console.log(`Not right: ${s}`);
    if (what === 'check' && wrong.length) process.exitCode = 1;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
