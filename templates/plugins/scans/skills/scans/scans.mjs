#!/usr/bin/env node
// Free models, surfaces and skies from Poly Haven (https://polyhaven.com), all CC0:
//   node scans.mjs find model|surface|sky words [--at 1k]
//   node scans.mjs show model|surface|sky name name [--out folder]
//   node scans.mjs get  model|surface|sky name name folder [--at 1k] [--most 40]
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const API = 'https://api.polyhaven.com', FILES = 'dl.polyhaven.org', THUMBS = 'https://cdn.polyhaven.com/asset_img/thumbs';
/** Poly Haven asks each program to say who it is. */
const WHO = { 'user-agent': 'Cairvio/1.0' };
const KINDS = { model: 'models', surface: 'textures', sky: 'hdris' };
const NAME = /^[a-z0-9][\w-]{0,79}$/i, PATH = /^[\w-]+(\.[\w-]+)*(\/[\w-]+(\.[\w-]+)*){0,3}$/;
/** The pictures of a surface: its colour, its relief, and shade, roughness and metal in one. */
const SURFACE = { 'colour.jpg': 'Diffuse', 'relief.jpg': 'nor_gl', 'arm.jpg': 'arm' };
const MB = 1 << 20, HEAVY = 40;

async function ask(url, read, redirect = 'follow') {
  const gone = e => { throw Error(`Poly Haven can't be reached (${e.cause?.code ?? e.message}).`); };
  const r = await fetch(url, { headers: WHO, redirect, signal: AbortSignal.timeout(600_000) }).catch(gone);
  if (!r.ok) throw Error(`Poly Haven answered with ${r.status} for ${url}`);
  return read(r).catch(gone);
}
const json = url => ask(url, r => r.json()), bytes = url => ask(url, async r => Buffer.from(await r.arrayBuffer()));
/** A file of a known size, from where it was asked for and nowhere else. */
const file = (url, size) => ask(url, async r => {
  const parts = [];
  let got = 0;
  for await (const p of r.body) { got += p.length; if (got > size) throw Error('it sends more than it said'); parts.push(p); }
  return Buffer.concat(parts);
}, 'error');

/** One file of theirs, and never of another place. */
const theirs = f => { const url = new URL(f.url); if (url.protocol !== 'https:' || url.host !== FILES) throw Error(`This comes from an unexpected place: ${url.host}`); return url.href; };

const words = text => String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** How well something fits the words asked for. A word in its name says most. */
export function score(asked, name, a) {
  const near = (list, w) => list.some(x => x === w || x === `${w}s` || `${x}s` === w);
  const first = words(`${a.name} ${name.replaceAll('_', ' ')}`), kind = words([a.category, ...(a.categories ?? []), ...(a.tags ?? [])].join(' ')), rest = words(a.description);
  const fits = asked.reduce((n, w) => n + (near(first, w) ? 4 : near(kind, w) ? 2 : near(rest, w) ? 1 : 0), 0);
  // a whole piece of coast fits no game, so it comes after what does
  return fits && a.polycount > 300_000 ? fits / 2 : fits;
}

/** How many triangles a model really has: the list of Poly Haven counts them before it was made lighter. */
export const triangles = g => Math.round((g.meshes ?? []).flatMap(m => m.primitives ?? []).reduce((n, p) => n + ((p.mode ?? 4) === 4 ? g.accessors?.[p.indices ?? p.attributes?.POSITION]?.count ?? 0 : 0), 0) / 3);
const many = n => `${n.toLocaleString('en')} triangles`;

/** What there is to fetch, as path and file. `at`: how sharp the pictures are. */
export function filesOf(kind, name, all, at) {
  const no = () => Error(`"${name}" can't be had at ${at}. Try another size, or take another one.`);
  if (kind === 'sky') { const f = all.hdri?.[at]?.hdr; if (!f) throw no(); return [[`${name}.hdr`, f]]; }
  if (kind === 'model') { const f = all.gltf?.[at]?.gltf; if (!f) throw no(); return [[`${name}.gltf`, f], ...Object.entries(f.include ?? {})]; }
  const list = Object.entries(SURFACE).flatMap(([path, key]) => { const f = all[key]?.[at]?.jpg; return f ? [[path, f]] : []; });
  if (list[0]?.[0] !== 'colour.jpg') throw no();
  return list;
}
const weight = files => files.reduce((n, [, f]) => n + f.size, 0);
const mb = n => `${(n / MB).toFixed(1)} MB`;
const metres = (kind, a) => {
  const [w, d, h] = (a.dimensions ?? []).map(mm => Math.round(mm / 10) / 100);
  return kind === 'sky' || !w ? '' : kind === 'surface' ? `covers ${w} by ${d ?? w} m` : `${w} m wide, ${h} m high, ${d} m deep`;
};

async function find(kind, asked, at) {
  if (!asked.length) throw Error('Say what to look for, like: find model mossy rock');
  const all = await json(`${API}/assets?type=${KINDS[kind]}`);
  const best = Object.entries(all).filter(([n]) => NAME.test(n)).map(([name, a]) => ({ name, a, n: score(asked, name, a) })).filter(x => x.n).sort((x, y) => y.n - x.n || (y.a.download_count ?? 0) - (x.a.download_count ?? 0)).slice(0, 12);
  if (!best.length) return console.log(`Nothing found for "${asked.join(' ')}". Try one plain English word, like rock, chair or sand.`);
  const lines = await Promise.all(best.map(async ({ name, a }) => {
    const files = await json(`${API}/files/${name}`).then(f => filesOf(kind, name, f, at), () => null);
    const count = files && kind === 'model' ? await Promise.resolve(files[0][1]).then(theirs).then(json).then(g => many(triangles(g)), () => '') : '';
    return [`${name}: ${a.name}`, metres(kind, a), count, files ? mb(weight(files)) : `not at ${at}`, (a.description ?? '').slice(0, 140)].filter(Boolean).join(' | ');
  }));
  console.log(lines.join('\n'));
}

async function show(kind, names, out) {
  const to = out ? resolve(out) : mkdtempSync(join(tmpdir(), 'cairvio-scans-'));
  mkdirSync(to, { recursive: true });
  for (const name of names) {
    const file = join(to, `${name}.png`);
    writeFileSync(file, await bytes(`${THUMBS}/${name}.png?width=512&height=512&format=png`));
    console.log(file);
  }
}

/** The list of what came from where, with this one in it once. */
export function noted(text, { name, kind, title, by }) {
  const head = '# Where these come from\n\nAll from Poly Haven, free to use and change, also in what is sold ([CC0](https://polyhaven.com/license)).\n\n| Name | What | Made by |\n| --- | --- | --- |\n';
  const line = `| [${title}](https://polyhaven.com/a/${name}) | ${kind} | ${by} |`;
  const now = text || head;
  return now.includes(`(https://polyhaven.com/a/${name})`) ? now : `${now.trimEnd()}\n${line}\n`;
}

async function get(kind, names, folder, at, most) {
  const all = await json(`${API}/assets?type=${KINDS[kind]}`);
  for (const name of names) if (!Object.hasOwn(all, name)) throw Error(`Poly Haven has no ${kind} "${name}". Use a name that find gave.`);
  mkdirSync(folder, { recursive: true });
  for (const name of names) {
    const a = all[name], to = join(folder, name);
    if (existsSync(to)) { console.log(`${to} is there already, so it stays as it is.`); continue; }
    const files = filesOf(kind, name, await json(`${API}/files/${name}`), at), heavy = weight(files);
    if (!files.every(([, f]) => Number.isFinite(f.size))) throw Error(`Poly Haven doesn't say how big "${name}" is, so it isn't fetched.`);
    if (heavy > most * MB) throw Error(`"${name}" is ${mb(heavy)}, more than ${most} MB. Take a lighter one, or add --most ${Math.ceil(heavy / MB)} when it is worth that.`);
    // one that stops halfway never looks like a whole one
    const half = join(folder, `.${name}-${randomUUID().slice(0, 8)}`);
    try {
      for (const [path, f] of files) {
        if (!PATH.test(path)) throw Error(`"${name}" has a file with an unexpected name: ${path}`);
        const got = await file(theirs(f), f.size);
        if (createHash('md5').update(got).digest('hex') !== f.md5) throw Error(`"${name}" didn't arrive whole. Try again.`);
        mkdirSync(dirname(join(half, path)), { recursive: true });
        writeFileSync(join(half, path), got);
      }
      // who made it is written down first, so nothing ever stands there without it
      const list = join(folder, 'SOURCES.md');
      writeFileSync(list, noted(existsSync(list) ? readFileSync(list, 'utf8') : '', { name, kind, title: a.name ?? name, by: Object.keys(a.authors ?? {}).join(', ') }));
      renameSync(half, to);
    } catch (e) { rmSync(half, { recursive: true, force: true }); throw e; }
    console.log([`${to}: ${files.map(([p]) => p).join(', ')}`, metres(kind, a), kind === 'model' ? many(triangles(JSON.parse(readFileSync(join(to, `${name}.gltf`), 'utf8')))) : '', mb(heavy)].filter(Boolean).join(' | '));
  }
}

const USE = 'Use: node scans.mjs find model|surface|sky words, show model|surface|sky names, or get model|surface|sky names folder. With --at 1k, 2k or 4k, --most 40 (MB) and --out folder.';
async function main([what, kind, ...rest]) {
  if (!['find', 'show', 'get'].includes(what) || !Object.hasOwn(KINDS, kind ?? '')) throw Error(USE);
  const o = { at: '1k', most: String(HEAVY) }, list = [];
  for (let i = 0; i < rest.length; i++) {
    const key = /^--(at|most|out)$/.exec(rest[i])?.[1];
    if (key) { o[key] = rest[++i]; if (!o[key]) throw Error(`--${key} needs something after it.`); } else if (rest[i].startsWith('--')) throw Error(USE); else list.push(rest[i]);
  }
  if (!/^(?:1|2|4|8)k$/.test(o.at) || !(Number(o.most) > 0)) throw Error(USE);
  if (what === 'find') return find(kind, words(list.join(' ')), o.at);
  const folder = what === 'get' ? list.pop() : null, odd = list.find(n => !NAME.test(n));
  if (!list.length || odd) throw Error(odd ? `"${odd}" is no name. Use one that find gave.` : USE);
  return what === 'show' ? show(kind, list, o.out) : get(kind, list, resolve(folder), o.at, Number(o.most));
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
