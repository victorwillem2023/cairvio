import { posix } from 'node:path';
import * as zlib from 'node:zlib';
import { parseAllDocuments } from 'yaml';
import { CELL, type Ground, type Point } from '../shared/world';
import { sectionsOf } from './godotfile';
import { FileRef, plain, type Plain } from './gamevalues';

// Reads the levels of a game as their own files have them: Tiled, LDtk and Godot.

/** Something in a level, with everything its file says about it. `x` and `y` are its middle. Without them it is said for the whole level. */
export interface Mark { x?: number; y?: number; w: number; h: number; name: string; says: string[] }
/** Another level that lies in this one. */
export interface Inside { file: string; x: number; y: number }
export interface Level {
  file: string; part?: string; name: string;
  /** Where it begins in its own numbers. */
  x: number; y: number; w: number; h: number;
  marks: Mark[]; inside: Inside[]; lanes: Point[][];
  /** Only there when the file itself says where it lies beside the others. */
  at?: Point;
  /** What can be drawn. It is worked out only when somebody looks. */
  ground?: () => Ground;
}
/** Another file of the game, by its way from the top of the project. */
export type Reads = (path: string) => string | undefined;

/** So many pieces of one level are drawn. A bigger one is only an outline. */
const MOST = 240_000;
const beside = (file: string, to: string) => posix.normalize(posix.join(posix.dirname(file), to.replaceAll('\\', '/')));
const number = (v: unknown, or = 0) => { const n = Number(v); return Number.isFinite(n) ? n : or; };
/** Every word and number a value holds. A file it names comes by its way. */
export function wordsIn(v: unknown, out: string[] = []): string[] {
  if (v instanceof FileRef) out.push(v.to);
  else if (typeof v === 'string') { if (v.length < 2000) out.push(v); } else if (Array.isArray(v)) { if (v.length < 400) for (const x of v) wordsIn(x, out); } else if (plain(v)) for (const [k, x] of Object.entries(v)) { if (!/^\d+$/.test(k)) out.push(k.replace(/^file:/, '')); wordsIn(x, out); }
  return out;
}

const UNSAID: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" };
const letter = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const plainText = (t: string) => t.replace(/&(\w+|#\d+|#x[\da-f]+);/gi, (all, k: string) => (k.startsWith('#') ? letter(k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : UNSAID[k] ?? all));
interface Tag { name: string; its: Record<string, string>; kids: Tag[]; text: string }
/** Enough of XML for what Tiled writes. */
function xml(text: string): Tag {
  const top: Tag = { name: '', its: {}, kids: [], text: '' }, way = [top];
  for (const m of text.matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { way.at(-1)!.text += m[5]; continue; }
    if (!m[2]) continue;
    if (m[1]) { if (way.length > 1) way.pop(); continue; }
    const tag: Tag = { name: m[2], its: Object.fromEntries([...m[3]!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((x) => [x[1]!, plainText(x[2] ?? x[3] ?? '')])), kids: [], text: '' };
    way.at(-1)!.kids.push(tag);
    if (!m[4]) way.push(tag);
  }
  return top;
}
const ofName = (t: Tag | undefined, name: string) => t?.kids.filter((k) => k.name === name) ?? [];
function deep(t: Tag, name: string): Tag[] { return t.kids.flatMap((k) => (k.name === name ? [k] : k.name === 'group' ? deep(k, name) : [])); }

/** A level of Tiled in one shape, whether it was kept as XML or as JSON. */
interface Tiled { w: number; h: number; tw: number; th: number; flat: boolean; sets: { first: number; source?: string; own?: Sheet }[]; layers: { x: number; y: number; w: number; h: number; /** Kept in a way that can be read here. */ can: boolean; ids: () => number[] }[]; marks: Mark[] }
interface Sheet { file: string; tw: number; th: number; cols: number; gap: number; edge: number; /** Every tile has a picture of its own. */ own?: Map<number, { file: string; w: number; h: number }> }
const CAN_ZSTD = typeof zlib.zstdDecompressSync === 'function';
const canRead = (small: string | undefined) => !small || small === 'zlib' || small === 'gzip' || (small === 'zstd' && CAN_ZSTD);
/** The numbers of a layer. `null`: kept in a way that can't be read here. */
function idsIn(text: string, how: string | undefined, small: string | undefined): number[] {
  if (how === 'csv') return text.split(',').map((n) => number(n));
  if (how !== 'base64') return [];
  let b: Buffer = Buffer.from(text.trim(), 'base64');
  if (small === 'zlib') b = zlib.inflateSync(b, { maxOutputLength: 64 << 20 }); else if (small === 'gzip') b = zlib.gunzipSync(b, { maxOutputLength: 64 << 20 }); else if (small === 'zstd' && CAN_ZSTD) b = zlib.zstdDecompressSync(b); else if (small) return [];
  return Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32LE(i * 4));
}
const markAt = (o: Record<string, unknown>, says: string[]): Mark => { const w = number(o.width), h = number(o.height), up = o.gid === undefined ? 0 : h; return { x: number(o.x) + w / 2, y: number(o.y) + h / 2 - up, w, h, name: String(o.name ?? ''), says: [String(o.name ?? ''), String(o.type ?? o.class ?? ''), ...says].filter(Boolean) }; };
function tiledXml(text: string, file: string): Tiled | null {
  const map = ofName(xml(text), 'map')[0];
  if (!map) return null;
  const props = (t: Tag) => ofName(ofName(t, 'properties')[0], 'property').flatMap((p) => [p.its.name ?? '', p.its.value ?? p.text]);
  const layers = deep(map, 'layer').filter((l) => l.its.visible !== '0').flatMap((l) => {
    const d = ofName(l, 'data')[0], how = d?.its.encoding, small = d?.its.compression;
    return d ? (ofName(d, 'chunk').length ? ofName(d, 'chunk') : [{ ...d, its: { x: '0', y: '0', width: l.its.width ?? '0', height: l.its.height ?? '0' } }]).map((c) => ({ x: number(c.its.x), y: number(c.its.y), w: number(c.its.width), h: number(c.its.height), can: canRead(small), ids: () => (how ? idsIn(c.text, how, small) : ofName(c, 'tile').map((t) => number(t.its.gid))) })) : [];
  });
  return {
    w: number(map.its.width), h: number(map.its.height), tw: number(map.its.tilewidth, 16), th: number(map.its.tileheight, 16), flat: (map.its.orientation ?? 'orthogonal') === 'orthogonal', layers,
    sets: ofName(map, 'tileset').map((t) => ({ first: number(t.its.firstgid, 1), ...(t.its.source ? { source: beside(file, t.its.source) } : { own: sheetXml(t, file) }) })),
    marks: deep(map, 'objectgroup').flatMap((g) => ofName(g, 'object')).map((o) => markAt(o.its, props(o))),
  };
}
const sheetXml = (t: Tag, file: string): Sheet => { const i = ofName(t, 'image')[0]?.its, own = i ? [] : ofName(t, 'tile').flatMap((x): [number, { file: string; w: number; h: number }][] => { const p = ofName(x, 'image')[0]?.its; return p?.source ? [[number(x.its.id), { file: beside(file, p.source), w: number(p.width), h: number(p.height) }]] : []; }); return { ...(own.length ? { own: new Map(own) } : {}), file: i?.source ? beside(file, i.source) : '', tw: number(t.its.tilewidth, 16), th: number(t.its.tileheight, 16), cols: number(t.its.columns), gap: number(t.its.spacing), edge: number(t.its.margin) }; };
const listOf = (v: unknown): Plain[] => (Array.isArray(v) ? v.filter(plain) : []);
const ownJson = (t: Plain, file: string) => listOf(t.tiles).flatMap((x): [number, { file: string; w: number; h: number }][] => (typeof x.image === 'string' ? [[number(x.id), { file: beside(file, x.image), w: number(x.imagewidth), h: number(x.imageheight) }]] : []));
const sheetJson = (t: Plain, file: string): Sheet => ({ ...(typeof t.image !== 'string' && ownJson(t, file).length ? { own: new Map(ownJson(t, file)) } : {}), file: typeof t.image === 'string' ? beside(file, t.image) : '', tw: number(t.tilewidth, 16), th: number(t.tileheight, 16), cols: number(t.columns), gap: number(t.spacing), edge: number(t.margin) });
function tiledJson(map: Plain, file: string): Tiled | null {
  if (!Array.isArray(map.layers) || map.tilewidth === undefined) return null;
  const all = (l: Plain[]): Plain[] => l.flatMap((x) => (x.type === 'group' ? all(listOf(x.layers)) : [x])), its = all(listOf(map.layers));
  const ids = (l: Plain, d: unknown) => () => (Array.isArray(d) ? d.map((n) => number(n)) : typeof d === 'string' ? idsIn(d, 'base64', String(l.compression ?? '') || undefined) : []);
  return {
    w: number(map.width), h: number(map.height), tw: number(map.tilewidth, 16), th: number(map.tileheight, 16), flat: (map.orientation ?? 'orthogonal') === 'orthogonal',
    layers: its.filter((l) => l.type === 'tilelayer' && l.visible !== false).flatMap((l) => (Array.isArray(l.chunks) ? listOf(l.chunks) : [{ x: 0, y: 0, width: l.width, height: l.height, data: l.data }]).map((c) => ({ x: number(c.x), y: number(c.y), w: number(c.width), h: number(c.height), can: canRead(String(l.compression ?? '') || undefined), ids: ids(l, c.data) }))),
    sets: listOf(map.tilesets).map((t) => ({ first: number(t.firstgid, 1), ...(typeof t.source === 'string' ? { source: beside(file, t.source) } : { own: sheetJson(t, file) }) })),
    marks: its.flatMap((l) => listOf(l.objects)).map((o) => markAt(o, listOf(o.properties).flatMap((p) => [String(p.name ?? ''), ...wordsIn(p.value)]))),
  };
}
/** Tiled keeps in the highest bits how a tile is turned. */
const TURNED = 2 ** 29;
/** Where a level begins and ends. One without an end has its size in its pieces. */
function edgeOf(m: Tiled): { x: number; y: number; w: number; h: number } {
  let x = 0, y = 0, X = m.w, Y = m.h;
  for (const l of m.layers) { x = Math.min(x, l.x); y = Math.min(y, l.y); X = Math.max(X, l.x + l.w); Y = Math.max(Y, l.y + l.h); }
  return { x: x * m.tw, y: y * m.th, w: (X - x) * m.tw, h: (Y - y) * m.th };
}
function tiledGround(m: Tiled, read: Reads): Ground {
  const sheets: Ground['sheets'] = [], cells: number[] = [], edge = edgeOf(m), alone = new Map<string, number>();
  // a sheet that can't be drawn stays in the row, so its tiles aren't taken for those of the one before it
  const sets = m.sets.map((s) => {
    const t = s.own ?? (() => { const text = read(s.source!); if (!text) return null; if (/^\s*\{/.test(text)) return sheetJson(JSON.parse(text) as Plain, s.source!); const at = ofName(xml(text), 'tileset')[0]; return at ? sheetXml(at, s.source!) : null; })();
    return { ...(t ?? { file: '', tw: 0, th: 0, cols: 0, gap: 0, edge: 0 }), first: s.first, nr: t?.file && t.cols ? sheets.push({ file: t.file, tw: t.tw, th: t.th }) - 1 : -1 };
  }).sort((a, b) => b.first - a.first);
  for (const l of m.layers) l.ids().forEach((raw, i) => {
    const id = raw % TURNED, s = id && cells.length < MOST * CELL ? sets.find((x) => x.first <= id) : undefined;
    if (!s) return;
    const k = id - s.first, one = s.own?.get(k), x = (l.x + (i % l.w)) * m.tw - edge.x, y = (l.y + Math.floor(i / l.w) + 1) * m.th - edge.y;
    if (one) { let nr = alone.get(one.file); if (nr === undefined) alone.set(one.file, nr = sheets.push({ file: one.file, tw: one.w, th: one.h }) - 1); cells.push(nr, 0, 0, x, y - one.h, Math.floor(raw / TURNED)); }
    if (s.nr < 0) return;
    // a tile that is higher than the grid stands on its cell
    cells.push(s.nr, s.edge + (k % s.cols) * (s.tw + s.gap), s.edge + Math.floor(k / s.cols) * (s.th + s.gap), x, y - s.th, Math.floor(raw / TURNED));
  });
  return { w: edge.w, h: edge.h, sheets, cells };
}
/** Some games keep what happens in a level in a file with the same name, counted in tiles. */
function besides(file: string, tw: number, th: number, read: Reads): Mark[] {
  const text = read(file.replace(/\.\w+$/, '.yaml')) ?? read(file.replace(/\.\w+$/, '.yml')), out: Mark[] = [];
  if (!text) return out;
  const look = (v: unknown, name: string) => {
    if (Array.isArray(v)) { for (const x of v) look(x, name); return; }
    if (!plain(v)) return;
    const w = number(v.width, 1) * tw, h = number(v.height, 1) * th;
    if (typeof v.x === 'number' && typeof v.y === 'number') out.push({ x: v.x * tw + w / 2, y: v.y * th + h / 2, w, h, name, says: wordsIn(v) });
    else if (Object.values(v).some(plain)) for (const [k, x] of Object.entries(v)) look(x, k); else out.push({ w: 0, h: 0, name, says: wordsIn(v) });
  };
  try { look(parseAllDocuments(text, { logLevel: 'silent' })[0]?.toJS(), ''); } catch { /* the page already says that this file can't be read */ }
  return out;
}
function tiled(text: string, file: string, read: Reads): Level[] {
  const m = /^\s*\{/.test(text) ? tiledJson(JSON.parse(text) as Plain, file) : tiledXml(text, file);
  if (!m) return [];
  const { x, y, w, h } = edgeOf(m);
  return [{ file, name: nameOf(file), x, y, w, h, marks: [...m.marks, ...besides(file, m.tw, m.th, read)], inside: [], lanes: [], ...(m.flat && m.sets.length && m.layers.some((l) => l.can) ? { ground: () => tiledGround(m, read) } : {}) }];
}

function ldtk(text: string, file: string, read: Reads): Level[] {
  const all = JSON.parse(text) as Plain, worlds = listOf(all.worlds).length ? listOf(all.worlds) : [all], defs = plain(all.defs) ? listOf(all.defs.tilesets) : [];
  return worlds.flatMap((world) => {
    // in a row or in a column their place says nothing
    const lies = /free|grid/i.test(String(world.worldLayout ?? ''));
    return listOf(world.levels).map((l): Level => {
      // each level can stand in a file of its own
      const far = Array.isArray(l.layerInstances) || typeof l.externalRelPath !== 'string' ? undefined : read(beside(file, l.externalRelPath)), its = far ? (JSON.parse(far) as Plain) : l;
      const layers = listOf(its.layerInstances), part = String(l.identifier ?? l.uid);
      const marks = layers.flatMap((y) => listOf(y.entityInstances)).map((e) => { const [x, y] = Array.isArray(e.px) ? e.px : [0, 0], w = number(e.width), h = number(e.height), name = String(e.__identifier ?? ''); return { x: number(x) + w / 2, y: number(y) + h / 2, w, h, name, says: [name, ...listOf(e.fieldInstances).flatMap((f) => [String(f.__identifier ?? ''), ...wordsIn(f.__value)])] }; });
      const ground = (): Ground => {
        const sheets: Ground['sheets'] = [], cells: number[] = [];
        for (const y of [...layers].reverse()) {
          const rel = typeof y.__tilesetRelPath === 'string' ? y.__tilesetRelPath : '', size = number(defs.find((d) => d.uid === y.__tilesetDefUid)?.tileGridSize, number(y.__gridSize, 16));
          if (!rel || y.visible === false) continue;
          const nr = sheets.push({ file: beside(file, rel), tw: size, th: size }) - 1;
          for (const t of [...listOf(y.autoLayerTiles), ...listOf(y.gridTiles)]) if (Array.isArray(t.src) && Array.isArray(t.px) && cells.length < MOST * CELL) cells.push(nr, number(t.src[0]), number(t.src[1]), number(t.px[0]) + number(y.__pxTotalOffsetX), number(t.px[1]) + number(y.__pxTotalOffsetY), (number(t.f) & 1 ? 4 : 0) + (number(t.f) & 2 ? 2 : 0));
        }
        return { w: number(l.pxWid), h: number(l.pxHei), sheets, cells };
      };
      return { file, part, name: nameOf(part), x: 0, y: 0, w: number(l.pxWid), h: number(l.pxHei), marks, inside: [], lanes: [], ...(lies ? { at: [number(l.worldX), number(l.worldY)] } : {}), ...(layers.some((y) => y.__tilesetRelPath) ? { ground } : {}) };
    });
  });
}

/** One step in a 3D game is this much on the map. */
const STEP = 32;
const numbers = (v: unknown): number[] => (Array.isArray(v) ? v.map((n) => number(n)) : typeof v === 'number' ? [v] : []);
interface Cell { cx: number; cy: number; sheet: number; ax: number; ay: number; turn: number }
/** The tiles of a layer, in the two ways that Godot 4 keeps them. */
function godotCells(v: unknown): Cell[] {
  if (typeof v === 'string') {
    const b = Buffer.from(v, 'base64'), out: Cell[] = [];
    for (let i = 2; i + 12 <= b.length; i += 12) out.push({ cx: b.readInt16LE(i), cy: b.readInt16LE(i + 2), sheet: b.readUInt16LE(i + 4), ax: b.readUInt16LE(i + 6), ay: b.readUInt16LE(i + 8), turn: b.readUInt16LE(i + 10) });
    return out;
  }
  const l = numbers(v), out: Cell[] = [], low = (n: number) => n & 0xffff, high = (n: number) => (n >> 16) & 0xffff, signed = (n: number) => (n << 16) >> 16;
  for (let i = 0; i + 3 <= l.length; i += 3) out.push({ cx: signed(low(l[i]!)), cy: signed(high(l[i]!)), sheet: low(l[i + 1]!), ax: high(l[i + 1]!), ay: low(l[i + 2]!), turn: high(l[i + 2]!) });
  return out;
}
interface TileSet { tw: number; th: number; flat: boolean; sheets: Map<number, Sheet> }
function tileSet(its: Plain, sub: (v: unknown) => Plain | undefined): TileSet {
  const [tw = 16, th = 16] = numbers(its.tile_size), sheets = new Map<number, Sheet>();
  for (const [k, v] of Object.entries(its)) {
    const s = k.startsWith('sources/') ? sub(v) : undefined;
    if (!s || !(s.texture instanceof FileRef)) continue;
    const [w = 16, h = w] = numbers(s.texture_region_size), [gap = 0] = numbers(s.separation), [edge = 0] = numbers(s.margins);
    sheets.set(number(k.slice(8)), { file: s.texture.to, tw: w, th: h, cols: 1, gap, edge });
  }
  return { tw, th, flat: !number(its.tile_shape), sheets };
}
/** A curve as points somebody can walk. */
function curve(l: number[]): Point[] {
  const out: Point[] = [], N = 10;
  for (let i = 0; i + 12 <= l.length; i += 6) {
    const p = [0, 1].map((d) => [l[i + 4 + d]!, l[i + 4 + d]! + l[i + 2 + d]!, l[i + 10 + d]! + l[i + 6 + d]!, l[i + 10 + d]!]);
    for (let k = i ? 1 : 0; k <= N; k++) { const t = k / N, u = 1 - t; out.push(p.map(([a, b, c, d]) => u ** 3 * a! + 3 * u * u * t * b! + 3 * u * t * t * c! + t ** 3 * d!) as Point); }
  }
  return out;
}
/** A window with buttons is no place. */
const PANEL = /^(?:Control|CanvasLayer|Panel|Button|Label|Window|Popup)|(?:Container|Rect|Button|Label|Bar)$/;
const LOOKS = /^(?:script|texture\w*|shape|material|sprite_frames|animations?|libraries|stream|mesh|polygon|points|curve|theme|frames?|z_index|modulate|metadata\/.*)$/;
function godot(text: string, file: string, home: string, read: Reads): Level[] {
  if (!/^\[gd_scene\b/.test(text)) return [];
  const all = sectionsOf(text, home, (k, tag) => tag === 'node' ? !/^(?:metadata\/|polygon$|navigation_)/.test(k) : /^(?:sources\/|tile_|texture$|texture_region_size$|separation$|margins$|_data$|points$)|^[a-z]\w*_?(?:data|id|item|enemy|quest|key)$/.test(k));
  const nodes = all.filter((s) => s.tag === 'node'), root = nodes[0];
  if (!root || (PANEL.test(root.its.type ?? '') && !nodes.some((n) => /^TileMap/.test(n.its.type ?? '')))) return [];
  const at = new Map<string, [x: number, y: number, by: number]>(), marks: Mark[] = [], inside: Inside[] = [], lanes: Point[][] = [], layers: { cells: Cell[]; set: TileSet; x: number; y: number; by: number }[] = [], sets = new Map<unknown, TileSet>();
  const setOf = (v: unknown): TileSet | null => {
    if (!v) return null;
    let set = sets.get(v instanceof FileRef ? v.to : v);
    if (set) return set;
    if (v instanceof FileRef) { const t = read(v.to), its = t ? sectionsOf(t, home, (k) => !k.includes('terrain') && !k.startsWith('custom_')) : [], main = its.find((s) => s.tag === 'resource'); if (!main) return null; set = tileSet(main.values, (x) => (plain(x) ? x : undefined)); } else set = plain(v) ? tileSet(v, (x) => (plain(x) ? x : undefined)) : undefined;
    if (set) sets.set(v instanceof FileRef ? v.to : v, set);
    return set ?? null;
  };
  for (const n of nodes) {
    const { its, values: v } = n, parent = its.parent, path = parent === undefined ? '.' : parent === '.' ? its.name! : `${parent}/${its.name}`, [px, py, by] = at.get(parent ?? '') ?? [0, 0, 1];
    const [x, y] = spotOf(v), here: [number, number, number] = [px + x * by, py + y * by, by * (numbers(v.scale)[0] || 1)];
    at.set(path, here);
    const says = [its.name ?? '', ...(its.instance ? [its.instance] : []), ...Object.entries(v).flatMap(([k, x]) => (LOOKS.test(k) || /tile_(?:map_)?data$|^tile_set$/.test(k) ? [] : wordsIn(x)))];
    if (its.instance && parent !== undefined) inside.push({ file: its.instance, x: here[0], y: here[1] });
    marks.push({ x: here[0], y: here[1], w: 0, h: 0, name: its.name ?? '', says });
    const drawn = Object.entries(v).filter(([k]) => /^(?:tile_map_data|layer_\d+\/tile_data)$/.test(k)), set = drawn.length ? setOf(v.tile_set) : null;
    if (set && v.visible !== false) for (const [, d] of drawn) layers.push({ cells: godotCells(d), set, x: here[0], y: here[1], by: here[2] });
    const line = plain(v.curve) && plain(v.curve._data) ? curve(numbers(v.curve._data.points)) : [];
    if (line.length > 1) lanes.push(line.map(([a, b]) => [here[0] + a * here[2], here[1] + b * here[2]]));
  }
  return [godotLevel(file, marks, inside, lanes, layers)];
}
function spotOf(v: Plain): Point {
  const t = numbers(v.transform), p = numbers(v.position);
  if (t.length === 12) return [t[9]! * STEP, t[11]! * STEP];
  return p.length === 3 ? [p[0]! * STEP, p[2]! * STEP] : [p[0] ?? 0, p[1] ?? 0];
}
type Drawn = { cells: Cell[]; set: TileSet; x: number; y: number; by: number }[];
function godotLevel(file: string, marks: Mark[], inside: Inside[], lanes: Point[][], every: Drawn): Level {
  // small pixels are often shown five times as big: on the map the ground has its own size again
  const by = every[0]?.by ?? 1, layers = every.filter((l) => Math.abs(l.by - by) < 1e-6).map((l) => ({ ...l, x: l.x / by, y: l.y / by, by: 1 }));
  if (by !== 1) { for (const m of [...marks, ...inside]) { m.x = m.x! / by; m.y = m.y! / by; } for (const l of lanes) for (const p of l) { p[0] /= by; p[1] /= by; } }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const over = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  const flat = layers.some((l) => l.set.flat && l.set.sheets.size);
  for (const l of layers) for (const c of l.cells) { over(l.x + c.cx * l.set.tw, l.y + c.cy * l.set.th); over(l.x + (c.cx + 1) * l.set.tw, l.y + (c.cy + 1) * l.set.th); }
  const drawn = x1 > x0;
  // with a ground, what stands far outside it waits there until the game needs it
  if (!drawn) { for (const m of marks.slice(1)) over(m.x!, m.y!); for (const l of lanes) for (const p of l) over(p[0], p[1]); }
  if (!Number.isFinite(x0)) x0 = y0 = x1 = y1 = 0;
  const edge = drawn ? 0 : STEP, x = x0 - edge, y = y0 - edge, w = Math.max(x1 - x0 + edge * 2, STEP * 2), h = Math.max(y1 - y0 + edge * 2, STEP * 2);
  const ground = (): Ground => {
    const sheets: Ground['sheets'] = [], cells: number[] = [], nrs = new Map<Sheet, number>();
    for (const l of layers) for (const c of l.cells) {
      const s = l.set.sheets.get(c.sheet);
      if (!s || !l.set.flat || cells.length >= MOST * CELL) continue;
      let nr = nrs.get(s);
      if (nr === undefined) nrs.set(s, nr = sheets.push({ file: s.file, tw: s.tw, th: s.th }) - 1);
      cells.push(nr, s.edge + c.ax * (s.tw + s.gap), s.edge + c.ay * (s.th + s.gap), l.x - x + c.cx * l.set.tw, l.y - y + c.cy * l.set.th, ((c.turn >> 12) & 1 ? 4 : 0) + ((c.turn >> 13) & 1 ? 2 : 0) + ((c.turn >> 14) & 1));
    }
    return { w, h, sheets, cells };
  };
  return { file, name: nameOf(file), x, y, w, h, marks, inside, lanes, ...(flat && drawn ? { ground } : {}) };
}

const nameOf = (file: string) => { const t = posix.basename(file).replace(/\.\w+$/, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([a-z]{3})(\d)/g, '$1 $2').replace(/[_-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** What a level can be called. */
export const LEVEL = /\.(?:tmx|tmj|ldtk|tscn|json)$/i;
/** Empty for a file that is no level. Throws when it can't be read. */
export function levelsOf(text: string, file: string, home: string, read: Reads): Level[] {
  if (/\.(?:tmx|tmj)$/i.test(file)) return tiled(text, file, read);
  if (/\.ldtk$/i.test(file)) return ldtk(text, file, read);
  if (/\.tscn$/i.test(file)) return godot(text, file, home, read);
  return /"tilewidth"\s*:/.test(text) && /"layers"\s*:/.test(text) ? tiled(text, file, read) : [];
}
