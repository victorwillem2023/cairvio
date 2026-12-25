import { list, meeting, tiedOf, type Content, type Thing, type Tied } from './content';
import type { Area, Place, Point, Way } from './world';

// The game map: what a game is made of, in the shape the game itself has. A world when its files hold levels, a road when things open one
// after another, and a web as long as there is neither. It is worked out again each time, so it grows with the game.

export type Shape = 'world' | 'road' | 'web';
export interface Dot { thing: number; x: number; y: number; place?: number; loose?: true; by?: number; level?: number }
export interface Road { /** What the files call it. */ field: string; word: string; line: Point[]; /** The game's own, and not laid out here. */ own: boolean; from: number; to: number; half: number; ticks: { at: number; a: Point; b: Point }[]; /** The longest stretch on which nothing new comes. */ quiet: { from: number; to: number; line: Point[] } | null }
/** Things of one sort that lie together in the web. */
export interface Ring { shelf: number; x: number; y: number; r: number }
export interface Scene { shape: Shape; dots: Dot[]; places: Place[]; ways: Way[]; road: Road | null; rings: Ring[] }

// ---- which shape ----
/** A guess: so many things at so many different spots make a road. */
const ROAD = { things: 8, spots: 4 };
const STEP_WORD = /(?:^| )(wave|round|stage|day|floor|chapter|level|lvl)(?: (?:level|number|nr))?$/i;
/** What things open by, such as a wave or a day, and at which one each of them does. */
export function stepsOf(c: Content): { field: string; word: string; at: Map<number, number> } | null {
  const by = new Map<string, { field: string; at: Map<number, number> }>();
  for (const t of c.things) for (const [k, v] of t.nums) {
    const word = STEP_WORD.exec(k)?.[1]?.toLowerCase().replace('lvl', 'level');
    if (!word || v < 0) continue;
    const had = by.get(word) ?? { field: k, at: new Map<number, number>() };
    if (!had.at.has(t.id)) had.at.set(t.id, v);
    by.set(word, had);
  }
  const best = [...by].filter(([, x]) => x.at.size >= ROAD.things && new Set(x.at.values()).size >= ROAD.spots).sort((a, b) => b[1].at.size - a[1].at.size)[0];
  return best ? { word: best[0], ...best[1] } : null;
}
/** Every shape this game can have. The first one says most. */
export function shapesOf(c: Content): Shape[] {
  const out: Shape[] = [];
  if (c.world.places.length && (c.world.stands.length || !c.things.length)) out.push('world');
  if (stepsOf(c)) out.push('road');
  if (c.things.length) out.push('web');
  return out;
}

// ---- the kinds ----
/** The sorts of things on the map, those with most on it first. `on`: shown from the start; the others are how the game is built, and one press away. */
export interface Kind { shelf: number; name: string; many: number; on: boolean }
const PLAYED = 0.3;
export function kindsOn(c: Content, { dots, shape }: Pick<Scene, 'dots' | 'shape'>): Kind[] {
  const here = c.shelves.map(() => new Set<number>()), told = c.shelves.map(() => 0);
  for (const d of dots) here[c.things[d.thing]!.shelf]!.add(d.thing);
  for (const t of c.things) if (t.picture || t.price !== undefined) told[t.shelf]!++;
  for (const t of c.ties) if (t.how === 'gives' || t.how === 'sells') told[c.things[t.from]!.shelf]! += 1;
  const all = c.shelves.flatMap((s, shelf): Kind[] => (here[shelf]!.size ? [{ shelf, name: s.name, many: here[shelf]!.size, on: shape === 'road' || told[shelf]! >= s.many * PLAYED }] : [])).sort((a, b) => Number(b.on) - Number(a.on) || b.many - a.many);
  return all.some((k) => k.on) ? all : all.map((k) => ({ ...k, on: true }));
}

// ---- the web ----
/** Room for one thing in the web. */
const ROOM = 46;
/** Like the seeds of a sunflower: the first thing keeps its spot when another one comes. */
const seed = (n: number): Point => { const a = n * 2.399963, r = ROOM * Math.sqrt(n + 0.5); return [Math.cos(a) * r, Math.sin(a) * r]; };
function web(c: Content): Pick<Scene, 'dots' | 'rings'> {
  const { meet } = meeting(c), on = meet.length ? meet : c.shelves.map((_, i) => i), rings: Ring[] = [], dots: Dot[] = [], pull = new Map<string, number>();
  for (const t of c.ties) { const a = c.things[t.from]!.shelf, b = c.things[t.to]!.shelf; pull.set(`${a} ${b}`, (pull.get(`${a} ${b}`) ?? 0) + 1); }
  for (const shelf of on) {
    const r = ROOM * Math.sqrt(c.shelves[shelf]!.many + 1) + 26, free = (x: number, y: number) => rings.every((q) => Math.hypot(q.x - x, q.y - y) >= q.r + r + 24);
    let best: Point = [0, 0], least = Infinity;
    // as near as it can to what it is tied to, without lying over anything
    if (rings.length) for (const q of rings) for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2, d = q.r + r + 25, x = q.x + Math.cos(a) * d, y = q.y + Math.sin(a) * d * 0.999;
      const cost = rings.reduce((n, o) => n + Math.hypot(o.x - x, (o.y - y) * 1.35) * (1 + Math.min(40, (pull.get(`${shelf} ${o.shelf}`) ?? 0) + (pull.get(`${o.shelf} ${shelf}`) ?? 0))), 0);
      if (cost < least && free(x, y)) { least = cost; best = [x, y]; }
    }
    rings.push({ shelf, x: best[0], y: best[1], r });
    c.things.filter((t) => t.shelf === shelf).forEach((t, i) => { const [x, y] = seed(i); dots.push({ thing: t.id, x: best[0] + x, y: best[1] + y }); });
  }
  return { dots, rings };
}

// ---- the road ----
const LONG = 12_000, HALF = 150, TICKS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
const lengths = (l: readonly Point[]) => { const out = [0]; for (let i = 1; i < l.length; i++) out.push(out[i - 1]! + Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1])); return out; };
/** A road that turns back at its ends, for a game that has no road of its own. */
function turning(): Point[] {
  const out: Point[] = [], rows = 4, wide = LONG / rows - 700, high = 560;
  for (let r = 0; r < rows; r++) {
    const right = r % 2 === 0, y = r * high;
    for (let k = 0; k <= 20; k++) out.push([(right ? k / 20 : 1 - k / 20) * wide, y]);
    if (r < rows - 1) for (let k = 1; k < 20; k++) { const a = -Math.PI / 2 + (k / 20) * Math.PI; out.push([(right ? wide : 0) + (right ? 1 : -1) * Math.cos(a) * (high / 2), y + high / 2 + Math.sin(a) * (high / 2)]); }
  }
  return out;
}
/** A spot on the road, and `off` beside it. */
function walker(line: Point[]) {
  const far = lengths(line), all = far.at(-1)!;
  return (share: number, off = 0): Point => {
    const d = Math.min(1, Math.max(0, share)) * all;
    let i = 1; while (i < line.length - 1 && far[i]! < d) i++;
    const [ax, ay] = line[i - 1]!, [bx, by] = line[i]!, n = far[i]! - far[i - 1]! || 1, t = (d - far[i - 1]!) / n, ux = (bx - ax) / n, uy = (by - ay) / n;
    return [ax + (bx - ax) * t - uy * off, ay + (by - ay) * t + ux * off];
  };
}
/** On less than this share of the road nothing new is no news. */
const QUIET = 0.2;
function road(c: Content): Pick<Scene, 'dots' | 'road'> {
  const steps = stepsOf(c);
  if (!steps) return { dots: [], road: null };
  const its = [...c.world.lanes].sort((a, b) => lengths(b).at(-1)! - lengths(a).at(-1)!)[0], own = Boolean(its && its.length > 2 && lengths(its).at(-1)! > 0), raw = own ? its! : turning(), by = LONG / lengths(raw).at(-1)!;
  const line = raw.map(([x, y]): Point => [x * by, y * by]), at = walker(line), values = [...new Set(steps.at.values())].sort((a, b) => a - b), from = Math.min(values[0]!, 1), to = values.at(-1)!, share = (v: number) => 0.015 + 0.97 * ((v - from) / (to - from || 1));
  const shelves = [...new Set([...steps.at.keys()].map((id) => c.things[id]!.shelf))], full = new Map<string, number>(), dots: Dot[] = [], lane = (HALF * 2 - 40) / Math.max(1, shelves.length);
  for (const [id, v] of steps.at) {
    // every sort keeps its own side of the road, and more of one step stand a little further on
    const s = shelves.indexOf(c.things[id]!.shelf), k = full.get(`${s} ${v}`) ?? 0, wide = Math.max(1, Math.floor(lane / 24));
    full.set(`${s} ${v}`, k + 1);
    const [x, y] = at(share(v) + (Math.floor(k / wide) * 22) / LONG, -HALF + 20 + lane * s + 12 + (k % wide) * (lane / wide));
    dots.push({ thing: id, x, y });
  }
  const step = TICKS.find((t) => (to - from) / t <= 30) ?? 1000, ticks: Road['ticks'] = [];
  for (let v = Math.ceil(from / step) * step; v <= to; v += step) ticks.push({ at: v, a: at(share(v), -HALF), b: at(share(v), HALF) });
  const gap = values.slice(1).map((v, i) => ({ from: values[i]!, to: v })).sort((a, b) => b.to - b.from - (a.to - a.from))[0], long = gap && gap.to - gap.from >= Math.max(3, (to - from) * QUIET);
  return { dots, road: { field: steps.field, word: steps.word, line, own, from, to, half: HALF, ticks, quiet: long ? { ...gap, line: Array.from({ length: 80 }, (_, i) => at(share(gap.from) + ((share(gap.to) - share(gap.from)) * i) / 79)) } : null } };
}

export function sceneOf(c: Content, shape: Shape): Scene {
  const none = { places: [], ways: [], road: null, rings: [] };
  if (shape === 'world') return { ...none, shape, places: c.world.places, ways: c.world.ways, dots: c.world.stands.map((s) => ({ ...s })) };
  return shape === 'road' ? { ...none, shape, ...road(c) } : { ...none, shape, ...web(c) };
}

// ---- what it shows ----
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1]!;
/** What says how strong something is. The first one that enough places have is used for all of them, so they can be compared. */
const STRENGTH: [string, RegExp][] = [['level', /^(?:level|lvl)$/i], ['health', /^(?:max ?)?(?:hp|health|hit ?points)$/i], ['damage', /^(?:damage|attack|dmg|strength)$/i]];
/** Fewer places than this say nothing about a climb. */
const CLIMB = 3;
/** The number in the middle of what stands in each place, and what that number is. */
export function strengthOf(c: Content): { by: string; at: Map<number, number> } | null {
  for (const [by, re] of STRENGTH) {
    const all = new Map<number, number[]>();
    for (const s of c.world.stands) {
      const n = by === 'level' && s.level !== undefined ? s.level : c.things[s.thing]!.nums.find(([k]) => re.test(k))?.[1];
      if (n !== undefined && n > 0) { const l = all.get(s.place); if (l) l.push(n); else all.set(s.place, [n]); }
    }
    const at = new Map([...all].map(([p, l]) => [p, middle(l)]));
    if (at.size >= CLIMB && new Set(at.values()).size > 1) return { by, at };
  }
  return null;
}
/** When this share of a sort stands in the world, it says something that the others don't. */
const MOSTLY = 0.4;
/** Things that no level file names, though most of their sort do stand somewhere. */
export function nowhereOf(c: Content, only: ReadonlySet<number>): { shelf: number; ids: number[] }[] {
  if (!c.world.places.length) return [];
  const here = new Set([...c.world.stands.map((s) => s.thing), ...c.world.common]);
  return c.shelves.flatMap((s, shelf) => { if (!only.has(shelf)) return []; const its = c.things.filter((t) => t.shelf === shelf), ids = its.filter((t) => !here.has(t.id)).map((t) => t.id); return ids.length && its.length - ids.length >= Math.max(2, s.many * MOSTLY) ? [{ shelf, ids }] : []; });
}

/** Fewer places than this are a corner, and no part of the world to choose. */
const PART = 3;
/** The parts of the world somebody can look at one by one. Empty when it is all one. */
export function areasOf(c: Content): Area[] { const l = c.world.areas.filter((a) => a.places.length >= PART); return l.length > 1 || (l.length && c.world.areas.length > 1) ? l.slice(0, 6) : []; }

// ---- when it is worth a look ----
/** From here on a list no longer shows how it hangs together. A guess, so the numbers stand together. */
const GROWN = { shelves: 3, things: 10, places: 3 };
const singular = (w: string) => w.replace(/ies$/, 'y').replace(/(ch|sh|x|ss)es$/, '$1').replace(/([^su])s$/, '$1');
const plural = (w: string) => { const s = singular(w); return /(?:[^aeiou])y$/.test(s) ? s.replace(/y$/, 'ies') : /(?:ch|sh|x|s)$/.test(s) ? `${s}es` : `${s}s`; };
const counted = (n: number, w: string) => (n === 1 ? `one ${singular(w)}` : `${n} ${plural(w)}`);
/** How much there is on it by now. Someone who said "Not now" is asked again when it is twice as much. */
export const sizeOf = (c: Content): number => c.things.length + c.world.places.length;
/** Why it helps now, in the words of this game. Null as long as it is small. */
export function grownOf(c: Content): string | null {
  const { meet } = meeting(c), here = new Set(c.world.stands.map((s) => s.place)).size, things = c.things.filter((t) => meet.includes(t.shelf)).length;
  if (!(here >= GROWN.places || (meet.length >= GROWN.shelves && things >= GROWN.things) || stepsOf(c))) return null;
  const kinds = (meet.length ? meet : c.shelves.map((_, i) => i)).slice(0, here ? 2 : 4).map((i) => counted(c.shelves[i]!.many, c.shelves[i]!.name.toLowerCase()));
  return `Your game now has ${list([...(here ? [counted(c.world.places.length, 'places')] : []), ...kinds])}. See how they fit together.`;
}

/** Everything a page needs beside the picture, looked up once. */
export interface Known { tied: Tied; spots: Map<number, Dot[]> }
export function knownOf(c: Content, s: Scene): Known {
  const spots = new Map<number, Dot[]>();
  for (const d of s.dots) { const l = spots.get(d.thing); if (l) l.push(d); else spots.set(d.thing, [d]); }
  return { tied: tiedOf(c), spots };
}
/** What somebody looks for, the best fit first. */
export function foundIn(c: Content, find: string, most = 40): Thing[] {
  const q = find.trim().toLowerCase();
  if (!q) return [];
  return c.things.flatMap((t) => { const n = t.name.toLowerCase(), at = n.indexOf(q); return at < 0 ? [] : [{ t, r: n === q ? 0 : at === 0 ? 1 : 2 }]; }).sort((a, b) => a.r - b.r || a.t.name.length - b.t.name.length).slice(0, most).map((x) => x.t);
}
