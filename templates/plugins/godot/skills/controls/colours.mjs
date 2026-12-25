#!/usr/bin/env node
// Shows a picture of a game as somebody sees it who is colour-blind, and measures whether things in it can still be told apart. It works with a
// picture from any program.
//   node colours.mjs see <picture.png> <out.png>      four times the same picture: as it is, and for the three kinds of colour blindness
//   node colours.mjs apart <picture.png> enemy=0.2,0.3 friend=0.5,0.6 [more]     each two of these spots, from the left and from the top, from 0 to 1
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** Machado, Oliveira and Fernandes, 2009, at full strength: https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html */
const KINDS = {
  'without red (protan)': [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  'without green (deutan)': [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  'without blue (tritan)': [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
/** Under this two colours are hard to tell apart in a game that moves. It is a rule of thumb, not a norm. */
const CLOSE = 0.1;

const toLight = Float64Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toByte = l => { const c = Math.min(1, Math.max(0, l)); return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); };
/** A colour as somebody with this kind sees it. */
export const seen = ([r, g, b], m) => { const [x, y, z] = [toLight[r], toLight[g], toLight[b]]; return [0, 3, 6].map(i => toByte(m[i] * x + m[i + 1] * y + m[i + 2] * z)); };
/** How far two colours are apart to the eye (Oklab): 0 is the same, and black and white are 1. */
export function apart(one, two) {
  const [a, b] = [one, two].map(([r, g, b]) => {
    const [x, y, z] = [toLight[r], toLight[g], toLight[b]], l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z), m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z), s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  });
  return Math.hypot(...a.map((v, i) => v - b[i]));
}

export function readPng(file) {
  const b = readFileSync(file), parts = [];
  if (b.toString('latin1', 1, 4) !== 'PNG') throw Error(`${file} is no PNG.`);
  let head;
  for (let at = 8; at < b.length;) {
    const size = b.readUInt32BE(at), kind = b.toString('latin1', at + 4, at + 8), data = b.subarray(at + 8, at + 8 + size);
    if (kind === 'IHDR') head = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), each: { 2: 3, 6: 4 }[data[9]], plain: data[8] === 8 && !data[12] }; else if (kind === 'IDAT') parts.push(data);
    at += size + 12;
  }
  if (!head.plain || !head.each) throw Error(`${file} is a rare kind of PNG. Take the picture with play.mjs, or save it again as an ordinary one in colour, of 8 bits.`);
  const { w, h, each } = head, row = w * each, raw = inflateSync(Buffer.concat(parts)), now = Buffer.alloc(row * h), rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const from = y * (row + 1) + 1, how = raw[from - 1], to = y * row;
    for (let x = 0; x < row; x++) {
      const left = x >= each ? now[to + x - each] : 0, up = y ? now[to + x - row] : 0;
      let add = how === 1 ? left : how === 2 ? up : how === 3 ? (left + up) >> 1 : 0;
      if (how === 4) { const both = x >= each && y ? now[to + x - row - each] : 0, p = left + up - both, a = Math.abs(p - left), c = Math.abs(p - up), d = Math.abs(p - both); add = a <= c && a <= d ? left : c <= d ? up : both; }
      now[to + x] = raw[from + x] + add;
    }
  }
  for (let i = 0; i < w * h; i++) now.copy(rgb, i * 3, i * each, i * each + 3);
  return { w, h, rgb };
}
function writePng(file, { w, h, rgb }) {
  const raw = Buffer.alloc((w * 3 + 1) * h), head = Buffer.alloc(13);
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const part = (kind, data) => { const body = Buffer.concat([Buffer.from(kind, 'latin1'), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]));
}

/** Two by two: as it is, and then the three kinds in the order of KINDS. */
export function sheet({ w, h, rgb }) {
  const out = { w: w * 2, h: h * 2, rgb: Buffer.alloc(w * h * 12) }, ways = [null, ...Object.values(KINDS)], had = ways.map(() => new Map());
  ways.forEach((m, n) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, to = ((y + (n >> 1) * h) * w * 2 + x + (n % 2) * w) * 3, id = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
      if (m && !had[n].has(id)) had[n].set(id, seen([rgb[i], rgb[i + 1], rgb[i + 2]], m));
      out.rgb.set(m ? had[n].get(id) : rgb.subarray(i, i + 3), to);
    }
  });
  return out;
}

/** The colour in the middle of a small square, so one odd dot doesn't count. */
export function colourAt({ w, h, rgb }, x, y) {
  const cx = Math.min(w - 1, Math.floor(x * w)), cy = Math.min(h - 1, Math.floor(y * h)), all = [[], [], []];
  for (let j = Math.max(0, cy - 2); j <= Math.min(h - 1, cy + 2); j++) for (let i = Math.max(0, cx - 2); i <= Math.min(w - 1, cx + 2); i++) all.forEach((c, k) => c.push(rgb[(j * w + i) * 3 + k]));
  return all.map(c => c.sort((a, b) => a - b)[c.length >> 1]);
}

/** Each two spots, with how far they are apart for everybody. */
export function compare(spots) {
  return spots.flatMap((a, i) => spots.slice(i + 1).map(b => ({ one: a.name, two: b.name, far: { 'as it is': apart(a.colour, b.colour), ...Object.fromEntries(Object.entries(KINDS).map(([k, m]) => [k, apart(seen(a.colour, m), seen(b.colour, m))])) } })));
}

const USE = 'Use: node colours.mjs see <picture.png> <out.png>, or node colours.mjs apart <picture.png> enemy=0.2,0.3 friend=0.5,0.6.';
function main([what, file, ...rest]) {
  if (what === 'see' && file && rest.length === 1) {
    writePng(rest[0], sheet(readPng(file)));
    console.log(`${rest[0]}: top left as it is, then ${Object.keys(KINDS).join(', ')}.`);
    return;
  }
  if (what !== 'apart' || !file || rest.length < 2) throw Error(USE);
  const picture = readPng(file), spots = rest.map(r => { const m = /^([^=]+)=(0(?:\.\d+)?|1(?:\.0+)?),(0(?:\.\d+)?|1(?:\.0+)?)$/.exec(r); if (!m) throw Error(`"${r}" isn't clear. Like enemy=0.2,0.3, with numbers from 0 to 1.`); return { name: m[1], colour: colourAt(picture, Number(m[2]), Number(m[3])) }; });
  const hex = c => `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`;
  console.log(spots.map(s => `${s.name} is ${hex(s.colour)}`).join(', '));
  for (const { one, two, far } of compare(spots)) {
    const bad = Object.entries(far).filter(([, n]) => n < CLOSE).map(([k, n]) => `${k} ${n.toFixed(2)}`);
    if (bad.length) process.exitCode = 1;
    console.log(bad.length ? `${one} and ${two} look alike: ${bad.join(', ')}. Under ${CLOSE} is hard to see. Give one another shape, sign or brightness.` : `${one} and ${two} stay apart for everybody (${Math.min(...Object.values(far)).toFixed(2)} or more).`);
  }
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
