import { posix } from 'node:path';
import { meeting, type Content, type Thing } from '../shared/content';
import { NOWHERE, type Place, type Point, type Stand, type Way, type World } from '../shared/world';
import type { Level, Mark } from './levels';

/** A name of a level, and not of a table with data. */
const LEVEL = /\.(?:tscn|tmx|tmj|ldtk)(?:$|[\s,;])/i;

// Puts the levels of a game beside each other, and in them what their files name.

/** The same name, however a file writes it: "CaveBear", "cave_bear" and "cave bear". */
const bare = (t: string) => posix.basename(t.trim()).replace(/\.(?:tres|asset|json|ya?ml|tscn|tmx|tmj|png)$/i, '').toLowerCase().replace(/[\s_-]+/g, '');
/** A shorter name stands in too many words. */
const SHORT = 3;
/** What is named in this share of many levels is a word of the game's own language, and nothing that stands there. */
const EVERYWHERE = 0.6, MANY_PLACES = 10;
/** So many of one thing in one level say no more than this many. */
const CROWD = 40;
/** What another thing brings is shown this often in one place: a field has the same animals everywhere. */
const BROUGHT = 3;
const STRONG = /^(?:level|lvl|(?:max ?)?(?:hp|health))$/i;

/** `loose`: only a word in a longer text. */
interface Hit { id: number; loose: boolean }
type Finds = (says: string[], last?: string) => Hit[];
/** Finds which things some words name. */
function finder(c: Content): Finds {
  const { meet } = meeting(c), on = new Set(meet.length ? meet : c.shelves.map((_, i) => i)), ties = c.things.map(() => 0), by = new Map<string, Thing>(), exact = new Map<string, Thing>();
  for (const t of c.ties) { ties[t.from]!++; ties[t.to]!++; }
  for (const t of c.things) {
    if (!on.has(t.shelf)) continue;
    if (t.key === t.file) exact.set(t.key, t);
    const k = bare(t.key), had = by.get(k);
    // two sorts with one name, such as an enemy and its sound: the one that most is tied to
    if (k.length >= SHORT && !/^\d+$/.test(k) && (!had || ties[t.id]! > ties[had.id]!)) by.set(k, t);
  }
  return (says, name) => {
    const out = new Map<number, Hit>(), take = (s: string, loose: boolean) => { const t = exact.get(s) ?? by.get(bare(s)); if (t && !(loose && out.has(t.id))) out.set(t.id, { id: t.id, loose }); return Boolean(t); };
    for (const s of says) if (!take(s, false) && /[\s,;:|]/.test(s)) for (const w of s.split(/[^\w./-]+/)) if (w.length >= SHORT) take(w, true);
    if (name && !out.size) take(name.replace(/[\s_-]*\d+$/, ''), false);
    return [...out.values()];
  };
}

/** The same spot each time, though nobody says where exactly. */
const spread = (n: number): Point => { const a = n * 2.399963, r = Math.sqrt((n % 97) / 97); return [Math.cos(a) * r, Math.sin(a) * r]; };
/** From this size on it is a field where things are somewhere, and no spot. */
const AREA = 48;
/** Beside each other around one spot, the first one on it. */
const around = (n: number): Point => { const a = n * 2.399963, r = 24 * Math.sqrt(n % 40); return [Math.cos(a) * r, Math.sin(a) * r]; };
interface Named { mark: Mark; hits: Hit[] }

/** Which files are one thing, and which are places. In Godot both are scenes. */
function sortOut(levels: Level[], find: Finds): { places: Level[]; named: Map<Level, Named[]> } {
  const held = new Set(levels.flatMap((l) => l.inside.map((i) => i.file))), isThing = new Map<string, number>(), all = new Map<Level, Named[]>();
  // a door to the ford names a level, and not the trader at the ford; and what a scene itself is called is the name of the place
  const said = (l: Level, m: Mark) => m.says.filter((s, i) => !LEVEL.test(s) && !(i === 0 && m === l.marks[0] && /\.tscn$/i.test(l.file)));
  const read = (l: Level) => l.marks.map((mark): Named => { const its = mark.says.flatMap((s) => isThing.get(s) ?? []); return { mark, hits: its.length ? [...new Set(its)].map((id) => ({ id, loose: false })) : find(said(l, mark), mark === l.marks[0] && /\.tscn$/i.test(l.file) ? '' : mark.name) }; }).filter((n) => n.hits.length);
  for (const l of levels) if (/\.tscn$/i.test(l.file) && !l.ground) {
    const own = find([l.file], ''), root = l.marks[0] ? find(l.marks[0].says) : [], inIt = new Set(read(l).flatMap((n) => n.hits.map((h) => h.id))), one = own[0]?.id ?? (root.length === 1 ? root[0]!.id : inIt.size === 1 && held.has(l.file) ? [...inIt][0] : undefined);
    if (one !== undefined) isThing.set(l.file, one);
  }
  for (const l of levels) all.set(l, read(l));
  const places = levels.filter((l) => l.w > 0 && l.h > 0 && !isThing.has(l.file) && (!/\.tscn$/i.test(l.file) || l.ground || all.get(l)!.length || l.lanes.length));
  return { places, named: all };
}

/** Which place a mark leads to: its file names another level. */
function doorsOf(places: Level[]): { from: number; to: number; mark: Mark }[] {
  const by = new Map<string, number>(), exact = new Map<string, number>();
  // two levels with one name in two folders: only the way to the file says which one is meant
  places.forEach((l, i) => { const k = bare(l.part ?? l.file); exact.set(l.part ?? l.file, i); by.set(k, by.has(k) ? -1 : i); });
  return places.flatMap((l, from) => {
    const inIt = new Set(l.inside.map((i) => i.file)), out: { from: number; to: number; mark: Mark }[] = [], tiled = !/\.tscn$/i.test(l.file);
    for (const mark of l.marks) {
      const to = new Set<number>();
      for (const s of mark.says) for (const w of [s, ...(tiled ? s.split(/[\s,;|]+/) : [])]) {
        if (inIt.has(w) || w.length < SHORT) continue;
        const at = exact.get(posix.normalize(posix.join(posix.dirname(l.file), w))) ?? exact.get(w.replace(/^res:\/\//, '')) ?? (tiled || /\.tscn$/.test(w) ? by.get(bare(w)) : undefined);
        if (at !== undefined && at >= 0 && at !== from) to.add(at);
      }
      for (const t of to) out.push({ from, to: t, mark });
    }
    return out;
  });
}

/** What the files say about how some levels lie. */
interface Lies { name: string; at: Map<string, Point> }
interface Group { name: string; its: number[] }
const titled = (file: string) => { const t = posix.basename(file).replace(/\.\w+$/, '').replace(/[_-]+/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
interface Box { x: number; y: number; w: number; h: number }
const meets = (a: Box, b: Box, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** Where the files say nothing, each place lies on the side where the door to it is. */
function byDoors(boxes: Box[], group: number[], doors: { from: number; to: number; mark: Mark }[], places: Level[]) {
  const done = [group[0]!], left = new Set(group.slice(1)), gap = 48;
  boxes[done[0]!]!.x = boxes[done[0]!]!.y = 0;
  for (let n = 0; n < done.length; n++) for (const d of doors) {
    if (d.from !== done[n] || !left.has(d.to)) continue;
    const a = boxes[d.from]!, b = boxes[d.to]!, l = places[d.from]!, dx = ((d.mark.x ?? l.x + l.w / 2) - l.x) / l.w, dy = ((d.mark.y ?? l.y + l.h / 2) - l.y) / l.h;
    const sides: [number, Point][] = [[1 - dx, [1, 0]], [1 - dy, [0, 1]], [dx, [-1, 0]], [dy, [0, -1]]];
    const [, [sx, sy]] = sides.sort((p, q) => p[0] - q[0])[0]!, taken = done.map((i) => boxes[i]!);
    b.x = sx ? a.x + (sx > 0 ? a.w + gap : -b.w - gap) : a.x + dx * a.w - b.w / 2;
    b.y = sy ? a.y + (sy > 0 ? a.h + gap : -b.h - gap) : a.y + dy * a.h - b.h / 2;
    // further on in that direction, until it lies free
    for (let hit = taken.find((t) => meets(b, t, gap / 2)); hit; hit = taken.find((t) => meets(b, t, gap / 2))) { if (sx > 0) b.x = hit.x + hit.w + gap; else if (sx < 0) b.x = hit.x - b.w - gap; else if (sy > 0) b.y = hit.y + hit.h + gap; else b.y = hit.y - b.h - gap; }
    left.delete(d.to); done.push(d.to);
  }
}
/** Which places hang together, and where each lies in its own group. */
function groupsOf(places: Level[], doors: { from: number; to: number; mark: Mark }[], maps: Lies[]): { boxes: Box[]; groups: Group[]; told: boolean } {
  const boxes = places.map((l): Box => ({ x: 0, y: 0, w: l.w, h: l.h })), groups: Group[] = [], free = new Set(places.keys()), of = new Map<string, number>(places.map((l, i) => [l.file, i]));
  for (const m of maps) {
    const g = [...m.at].flatMap(([f, [x, y]]) => { const i = of.get(f); if (i === undefined || !free.has(i)) return []; free.delete(i); boxes[i]!.x = x; boxes[i]!.y = y; return [i]; });
    if (g.length) groups.push({ name: m.name, its: g });
  }
  const files = new Map<string, number[]>();
  for (const i of free) if (places[i]!.at) { const l = files.get(places[i]!.file); if (l) l.push(i); else files.set(places[i]!.file, [i]); }
  for (const [f, g] of files) { for (const i of g) { [boxes[i]!.x, boxes[i]!.y] = places[i]!.at!; free.delete(i); } groups.push({ name: titled(f), its: g }); }
  // a scene that lies in another one, at the spot where that one has it
  const hosts = places.map((l) => l.inside.flatMap((s) => { const i = of.get(s.file); return i !== undefined && places[i] !== l ? [{ i, s }] : []; })), held = new Set(hosts.flatMap((h) => h.map((x) => x.i)));
  // from the outermost one inwards
  const fill = (i: number, g: number[]) => { free.delete(i); g.push(i); for (const { i: k, s } of hosts[i]!) if (free.has(k)) { boxes[k]!.x = boxes[i]!.x + s.x + places[k]!.x - places[i]!.x; boxes[k]!.y = boxes[i]!.y + s.y + places[k]!.y - places[i]!.y; fill(k, g); } return g; };
  for (const top of [true, false]) places.forEach((l, i) => { if (hosts[i]!.length && free.has(i) && (!top || !held.has(i))) groups.push({ name: l.name, its: fill(i, []) }); });
  const told = groups.some((g) => g.its.length > 1);
  while (free.size) {
    const g = [[...free].sort((a, b) => doors.filter((d) => d.from === b).length - doors.filter((d) => d.from === a).length || a - b)[0]!];
    free.delete(g[0]!);
    for (let n = 0; n < g.length; n++) for (const d of doors) if (d.from === g[n] && free.has(d.to)) { free.delete(d.to); g.push(d.to); }
    byDoors(boxes, g, doors, places); groups.push({ name: places[g[0]!]!.name, its: g });
  }
  return { boxes, groups, told };
}
/** Groups that nothing ties together lie in rows, the biggest first. */
function inRows(boxes: Box[], groups: Group[]) {
  const sized = groups.map(({ its: g }) => { const x = Math.min(...g.map((i) => boxes[i]!.x)), y = Math.min(...g.map((i) => boxes[i]!.y)); return { g, x, y, w: Math.max(...g.map((i) => boxes[i]!.x + boxes[i]!.w)) - x, h: Math.max(...g.map((i) => boxes[i]!.y + boxes[i]!.h)) - y }; }).sort((a, b) => b.w * b.h - a.w * a.h);
  const wide = Math.max(sized[0]?.w ?? 0, Math.sqrt(sized.reduce((n, s) => n + s.w * s.h, 0)) * 1.4), gap = Math.max(64, wide * 0.02);
  let x = 0, y = 0, high = 0;
  for (const s of sized) {
    if (x && x + s.w > wide) { x = 0; y += high + gap; high = 0; }
    for (const i of s.g) { boxes[i]!.x += x - s.x; boxes[i]!.y += y - s.y; }
    x += s.w + gap; high = Math.max(high, s.h);
  }
}

/** The files that say how the levels of Tiled lie beside each other. */
function mapsOf(texts: ReadonlyMap<string, string>): Lies[] {
  return [...texts].filter(([f]) => /\.world$/i.test(f)).flatMap(([f, t]) => {
    try { const l = (JSON.parse(t) as { maps?: { fileName?: unknown; x?: unknown; y?: unknown }[] }).maps; return Array.isArray(l) ? [{ name: titled(f), at: new Map(l.flatMap((m): [string, Point][] => (typeof m.fileName === 'string' ? [[posix.normalize(posix.join(posix.dirname(f), m.fileName)), [Number(m.x) || 0, Number(m.y) || 0]]] : []))) }] : []; } catch { return []; }
  }).sort((a, b) => b.at.size - a.at.size);
}

/** What stands where. What a shop sells and what a group of enemies is made of stands there too, by the one that brings it. */
function standsIn(c: Content, places: Level[], named: Map<Level, Named[]>, boxes: Box[]): { stands: Stand[]; common: number[] } {
  const out: Stand[] = [], inHow = new Map<number, Set<number>>(), gives = c.things.map((): Content['ties'] => []);
  for (const t of c.ties) if (t.how === 'gives' || t.how === 'sells' || (t.how === 'names' && (t.chance !== undefined || t.level !== undefined || t.many !== undefined || c.things[t.to]!.nums.some(([k]) => STRONG.test(k))))) gives[t.from]!.push(t);
  places.forEach((l, place) => { for (const n of named.get(l)!) for (const { id, loose } of n.hits) if (loose) { const s = inHow.get(id); if (s) s.add(place); else inHow.set(id, new Set([place])); } });
  const word = new Set(places.length >= MANY_PLACES ? [...inHow].filter(([, p]) => p.size > places.length * EVERYWHERE).map(([id]) => id) : []);
  places.forEach((l, place) => {
    const box = boxes[place]!, had = new Set<string>(), many = new Map<number, { all: number; drawn: number; first: Stand }>();
    const put = (id: number, m: Mark, n: number, more: Partial<Stand>, one: boolean) => {
      const loose = m.x === undefined || m.y === undefined, w = loose ? l.w * 0.6 : m.w, h = loose ? l.h * 0.6 : m.h, [a, b] = one ? [0, 0] : w >= AREA || h >= AREA ? spread(n).map((v, i) => v * (i ? h : w) / 2) as Point : around(n);
      const x = Math.min(box.w - 4, Math.max(4, (loose ? l.w / 2 : m.x! - l.x) + a)), y = Math.min(box.h - 4, Math.max(4, (loose ? l.h / 2 : m.y! - l.y) + b));
      const once = `${id} ${Math.round(x / 6)} ${Math.round(y / 6)}`, k = many.get(id);
      if (k) k.all++;
      if (had.has(once) || (k && k.drawn >= (more.by === undefined ? CROWD : BROUGHT))) return;
      const stand: Stand = { thing: id, place, x: Math.round(box.x + x), y: Math.round(box.y + y), ...(loose ? { loose: true as const } : {}), ...more };
      had.add(once); out.push(stand);
      if (k) k.drawn++; else many.set(id, { all: 1, drawn: 1, first: stand });
    };
    for (const { mark, hits } of named.get(l)!) {
      let n = 0;
      const its = hits.filter((h) => !(h.loose && word.has(h.id))).map((h) => h.id);
      for (const id of its) put(id, mark, n++, {}, its.length === 1 && mark.x !== undefined);
      for (const id of its) for (const t of gives[id]!) put(t.to, mark, ++n, { by: id, ...(t.level !== undefined ? { level: t.level } : {}) }, false);
    }
    for (const { all, drawn, first } of many.values()) if (all > drawn) first.many = all;
  });
  const here = new Set(out.map((s) => s.thing));
  return { stands: out, common: [...word].filter((id) => !here.has(id)) };
}

const sum = (ids: number[], of: number[]) => ids.reduce((n, i) => n + of[i]!, 0);
export function worldOf(levels: Level[], c: Content, texts: ReadonlyMap<string, string>): World {
  if (!levels.length) return NOWHERE;
  const { places: all, named } = sortOut(levels, finder(c)), doors = doorsOf(all), { boxes, groups, told } = groupsOf(all, doors, mapsOf(texts));
  if (!all.length) return NOWHERE;
  inRows(boxes, groups);
  const places = all.map((l, id): Place => { const b = boxes[id]!; return { id, name: l.name, file: l.file, ...(l.part ? { part: l.part } : {}), x: Math.round(b.x), y: Math.round(b.y), w: Math.round(l.w), h: Math.round(l.h), ...(l.ground ? { ground: true as const } : {}) }; });
  // "Spyder route 1" beside "Spyder route 2": what all of them begin with says nothing
  for (const { its } of groups) {
    const first = new Map<string, number>(), word = (i: number) => places[i]!.name.split(' ')[0]!;
    for (const i of its) first.set(word(i), (first.get(word(i)) ?? 0) + 1);
    for (const i of its) { const p = places[i]!, rest = p.name.slice(word(i).length + 1); if (its.length >= 5 && first.get(word(i))! > its.length / 2 && rest) p.name = rest.charAt(0).toUpperCase() + rest.slice(1); }
  }
  const spot = (i: number, m?: Mark): Point => { const p = places[i]!, l = all[i]!, x = m?.x === undefined ? p.w / 2 : m.x - l.x, y = m?.y === undefined ? p.h / 2 : m.y - l.y; return [Math.round(p.x + Math.min(p.w, Math.max(0, x))), Math.round(p.y + Math.min(p.h, Math.max(0, y)))]; };
  const ways: Way[] = [], had = new Set<string>();
  for (const d of doors) {
    const once = [d.from, d.to].sort((a, b) => a - b).join(' ');
    if (had.has(once)) continue;
    had.add(once);
    ways.push({ from: d.from, to: d.to, a: spot(d.from, d.mark), b: spot(d.to, doors.find((x) => x.from === d.to && x.to === d.from)?.mark) });
  }
  const lanes = all.flatMap((l, i) => l.lanes.map((p) => p.map(([x, y]): Point => [Math.round(places[i]!.x + x - l.x), Math.round(places[i]!.y + y - l.y)])));
  const { stands, common } = standsIn(c, all, named, boxes), busy = places.map(() => 0);
  for (const s of stands) busy[s.place]!++;
  const areas = groups.map((g, i) => ({ name: groups.slice(0, i).some((x) => x.name === g.name) ? `${g.name} ${i + 1}` : g.name, places: g.its })).sort((a, b) => sum(b.places, busy) - sum(a.places, busy) || b.places.length - a.places.length);
  return { places, areas, stands, ways, lanes, laid: told ? 'files' : 'doors', common };
}
