import type { CodeAtlas, Link } from '../shared/code-map';
import type { Area } from './useCamera';

/** Where everything lies on the map of the code. What uses others stands on the left, and what others build on stands on the right. */
export interface Tile { id: number; x: number; y: number; wide: number; high: number; /** How many files are in it, drawn as dots. None on a file. */ dots: number }
export interface Frame extends Tile { tiles: Tile[]; /** What didn't fit in it, and where it says so. */ more: number; rest?: Tile }
export interface Laid { frames: Frame[]; links: Link[]; whole: Area }

export const WIDE = 164, LABEL = 28, DOT = 6, ACROSS = Math.floor((WIDE - 20) / DOT);
const GAP = 8, PAD = 12, HEAD = 60, ABOUT = 38, MOST = 48, BESIDE = 76, BELOW = 26;
/** A place on the map as wide as others, and as high as what is in it. */
const tall = (dots: number) => LABEL + (dots ? Math.ceil(dots / ACROSS) * DOT + 8 : 0);

/** So many names of files stand in one frame, as long as they can be read. Parts always stand there. */
const FILES = [MOST, 24, 14, 8];
/** Smaller than this nobody reads it. */
const READS = 0.78;

/** One frame with what is in it, in as many columns as keep it about as wide as it is high. */
function framed(map: CodeAtlas, id: number, about: boolean, most: number): Frame {
  const inside = [...map.inside[id]!].sort((a, b) => map.files[b]! - map.files[a]! || map.users(b) - map.users(a) || map.place(a).name.localeCompare(map.place(b).name));
  const shown = inside.slice(0, inside.length > most ? most - 1 : most), head = HEAD + (about ? ABOUT : 0);
  const all = shown.map((t): Tile => ({ id: t, x: 0, y: 0, wide: WIDE, dots: map.place(t).file ? 0 : map.files[t]!, high: tall(map.place(t).file ? 0 : map.files[t]!) }));
  if (inside.length > shown.length) all.push({ id: -1, x: 0, y: 0, wide: WIDE, dots: 0, high: LABEL });
  if (!all.length) return { id, x: 0, y: 0, wide: WIDE + 2 * PAD, high: head, dots: 0, tiles: [], more: 0 };
  const sum = all.reduce((n, t) => n + t.high + GAP, 0);
  const across = Math.min(all.length, Math.max(map.place(id).up === undefined ? 2 : 1, Math.round(Math.sqrt(sum / WIDE))));
  const down = Array.from({ length: across }, () => head);
  for (const t of all) {
    const c = down.indexOf(Math.min(...down));
    t.x = PAD + c * (WIDE + GAP); t.y = down[c]!;
    down[c]! += t.high + GAP;
  }
  return { id, x: 0, y: 0, wide: 2 * PAD + across * (WIDE + GAP) - GAP, high: Math.max(...down) - GAP + PAD, dots: 0, tiles: all.slice(0, shown.length), more: inside.length - shown.length, ...(inside.length > shown.length ? { rest: all.at(-1)! } : {}) };
}

/** `room`: what the window has for it. The map takes the number of columns that shows it largest, and leaves names of files out before it gets too small to read. */
export function lay(map: CodeAtlas, at: number | null, room = { width: 1100, height: 620 }): Laid {
  const all = FILES.map((most) => () => layWith(map, at, room.width / room.height, most));
  let laid = all[0]!();
  for (const next of all.slice(1)) { if (Math.min(room.width / laid.whole.right, room.height / laid.whole.bottom) >= READS) break; laid = next(); }
  return laid;
}

function layWith(map: CodeAtlas, at: number | null, shape: number, files: number): Laid {
  const ids = map.shown(at), links = map.between(ids);
  const frames = ids.map((id) => framed(map, id, Boolean(at === null && map.map.repos[id]!.about), map.inside[id]!.some((i) => !map.place(i).file) ? MOST : files));
  const leans = (id: number) => { const [out, into] = [links.filter((l) => l.from === id), links.filter((l) => l.to === id)].map((l) => l.reduce((n, x) => n + Math.sqrt(x.files), 0)); return out! + into! ? into! / (out! + into!) : 0.5; };
  const sorted = frames.map((f) => ({ f, by: leans(f.id) })).sort((a, b) => a.by - b.by || b.f.high - a.f.high).map((x) => x.f);
  let best: { columns: Frame[][]; size: number } | null = null;
  for (let n = 1; n <= Math.min(sorted.length, 14); n++) {
    const columns = inColumns(sorted, n);
    const wide = columns.reduce((s, c) => s + Math.max(...c.map((f) => f.wide)) + BESIDE, -BESIDE), high = Math.max(...columns.map((c) => c.reduce((s, f) => s + f.high + BELOW, -BELOW)));
    const size = Math.max(wide / shape, high);
    if (!best || size < best.size) best = { columns, size };
  }
  const columns = best?.columns ?? [];
  const middles = new Map<number, number>();
  const heights = columns.map((c) => c.reduce((s, f) => s + f.high + BELOW, -BELOW)), high = Math.max(0, ...heights);
  let x = 0;
  columns.forEach((c, i) => {
    // near what it hangs together with in the columns that already stand
    const pull = (f: Frame) => { const m = links.flatMap((l) => (l.from === f.id ? middles.get(l.to) ?? [] : l.to === f.id ? middles.get(l.from) ?? [] : [])); return m.length ? m.reduce((a, b) => a + b, 0) / m.length : high / 2; };
    const order = c.map((f) => ({ f, to: pull(f) })).sort((a, b) => a.to - b.to).map((o) => o.f);
    const wide = Math.max(...c.map((f) => f.wide));
    let y = (high - heights[i]!) / 2;
    for (const f of order) { f.x = x + (wide - f.wide) / 2; f.y = y; middles.set(f.id, y + f.high / 2); y += f.high + BELOW; for (const t of f.rest ? [...f.tiles, f.rest] : f.tiles) { t.x += f.x; t.y += f.y; } }
    x += wide + BESIDE;
  });
  return { frames, links, whole: { left: 0, top: 0, right: Math.max(1, x - BESIDE), bottom: Math.max(1, high) } };
}

/** The frames in order over `n` columns, as even as it goes. */
function inColumns(all: Frame[], n: number): Frame[][] {
  const each = all.reduce((s, f) => s + f.high + BELOW, 0) / n, columns: Frame[][] = [[]];
  let high = 0, past = 0;
  for (const f of all) {
    const h = f.high + BELOW;
    if (columns.at(-1)!.length && columns.length < n && past + high + h / 2 > each * columns.length) { past += high; high = 0; columns.push([]); }
    columns.at(-1)!.push(f);
    high += h;
  }
  return columns;
}

type Box = Pick<Tile, 'x' | 'y' | 'wide' | 'high'>;
/** The way a line runs from one box to another: out of the side that is nearest, or around at the right when they stand under each other. `off`: how far beside the middle. */
export function line(a: Box, b: Box, off: [number, number] = [0, 0]): string {
  const ay = a.y + a.high / 2 + off[0], by = b.y + b.high / 2 + off[1];
  if (a.x < b.x + b.wide && b.x < a.x + a.wide) { const x1 = a.x + a.wide, x2 = b.x + b.wide, out = Math.max(x1, x2) + 36; return `M${x1} ${ay}C${out} ${ay} ${out} ${by} ${x2} ${by}`; }
  const [x1, x2] = a.x < b.x ? [a.x + a.wide, b.x] : [a.x, b.x + b.wide], mid = (x1 + x2) / 2;
  return `M${x1} ${ay}C${mid} ${ay} ${mid} ${by} ${x2} ${by}`;
}

/** Ends that come to the same side of a frame stand apart from each other, in the order of where they come from. */
export function spread(frames: Frame[], links: Link[]): Map<Link, [number, number]> {
  const at = new Map(frames.map((f) => [f.id, f])), found = new Map<Link, [number, number]>(links.map((l) => [l, [0, 0]]));
  for (const f of frames) for (const right of [true, false]) {
    const here = links.flatMap((l) => { const end = l.from === f.id ? 0 : l.to === f.id ? 1 : -1; if (end < 0) return []; const o = at.get(end ? l.from : l.to)!; return (o.x + o.wide / 2 > f.x) === right ? [{ l, end, y: o.y + o.high / 2 }] : []; }).sort((a, b) => a.y - b.y);
    const each = Math.min(18, (f.high - 24) / Math.max(1, here.length));
    here.forEach((e, i) => { found.get(e.l)![e.end] = (i - (here.length - 1) / 2) * each; });
  }
  return found;
}
