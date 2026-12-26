import type { Spot } from './partmap';

// Where a drawing can lie on the map, and what a script does with its line.

export interface Box { left: number; top: number; right: number; bottom: number }
export const boxOf = (points: readonly { x: number; y: number }[]): Box | null => (points.length ? { left: Math.min(...points.map((p) => p.x)), top: Math.min(...points.map((p) => p.y)), right: Math.max(...points.map((p) => p.x)), bottom: Math.max(...points.map((p) => p.y)) } : null);
export const middleOf = (b: Box): Spot => [(b.left + b.right) / 2, (b.top + b.bottom) / 2];
const touch = (a: Box, b: Box, room: number) => a.left < b.right + room && b.left < a.right + room && a.top < b.bottom + room && b.top < a.bottom + room;
const STEP = 24, FAR = 60;
/** The corner of a free square, as near to a place as can be, and in sight when there is room there. */
export function freeSpot(size: number, near: Spot, taken: readonly Box[], sight: Box | null): Spot {
  let best: { at: Spot; cost: number } | null = null;
  for (let i = -FAR; i <= FAR; i++) for (let j = -FAR; j <= FAR; j++) {
    const x = Math.round(near[0] - size / 2 + i * STEP), y = Math.round(near[1] - size / 2 + j * STEP), box = { left: x, top: y, right: x + size, bottom: y + size };
    const cost = Math.hypot(i, j) + (sight && (box.left < sight.left || box.top < sight.top || box.right > sight.right || box.bottom > sight.bottom) ? 1000 : 0);
    if ((best && cost >= best.cost) || taken.some((t) => touch(box, t, 40))) continue;
    best = { at: [x, y], cost };
  }
  return best?.at ?? [Math.round(Math.max(near[0], ...taken.map((t) => t.right)) + 30), Math.round(near[1] - size / 2)];
}
/** The line of a mark, larger or smaller from its own middle. */
export function scaled(line: readonly number[], by: number): number[] {
  const b = boxOf(Array.from({ length: line.length / 2 }, (_, i) => ({ x: line[i * 2]!, y: line[i * 2 + 1]! })));
  if (!b) return [...line];
  const [x, y] = middleOf(b);
  return line.map((n, i) => Math.round((i % 2 ? y : x) + (n - (i % 2 ? y : x)) * by));
}
export const shifted = (line: readonly number[], dx: number, dy: number) => line.map((n, i) => Math.round(n + (i % 2 ? dy : dx)));
const holds = (b: Box, [x, y]: Spot, room = 0) => x > b.left - room && x < b.right + room && y > b.top - room && y < b.bottom + room;
const BENDS = [.1, -.1, .25, -.25, .45, -.45, .7, -.7, 1, -1], PARTS = 40;
/** The way from the edge of one box to the edge of another, in points. It bends round what lies between them, as far as it can. */
export function wayBetween(a: Box, b: Box, others: readonly Box[] = []): Spot[] {
  const p = middleOf(a), q = middleOf(b), dx = q[0] - p[0], dy = q[1] - p[1];
  let best: { way: Spot[]; cost: number } | null = null;
  for (const bend of BENDS) {
    const c: Spot = [(p[0] + q[0]) / 2 - dy * bend * 2, (p[1] + q[1]) / 2 + dx * bend * 2], all = Array.from({ length: PARTS + 1 }, (_, i): Spot => { const t = i / PARTS, u = 1 - t; return [u * u * p[0] + 2 * u * t * c[0] + t * t * q[0], u * u * p[1] + 2 * u * t * c[1] + t * t * q[1]]; });
    const from = all.findLastIndex((s) => holds(a, s, 6)) + 1, to = all.findIndex((s, i) => i >= from && holds(b, s, 6)), way = all.slice(from, to < 0 ? undefined : to), cost = way.filter((s) => others.some((o) => holds(o, s, 4))).length * 10 + Math.abs(bend) + (way.length < 5 ? 3 : 0);
    if (way.length > 1 && (!best || cost < best.cost - 1e-9)) best = { way, cost };
  }
  return best?.way ?? [p, q];
}
/** An arrow from the edge of one box to the edge of another, in one line. */
export function arrowLine(a: Box, b: Box, others: readonly Box[] = []): number[] {
  const way = wayBetween(a, b, others), q = way.at(-1)!, before = way.at(-3) ?? way[0]!, turn = Math.atan2(q[1] - before[1], q[0] - before[0]), side = (by: number): Spot => [q[0] - Math.cos(turn + by) * 18, q[1] - Math.sin(turn + by) * 18];
  return [...way, side(.5), q, side(-.5)].flatMap(([x, y]) => [Math.round(x), Math.round(y)]);
}

export const over = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
/** Where to look from, so a box on the map lies whole in the free part of the window. It moves as little as it can, and steps back only when the box doesn't fit. */
export function inSight(cam: { x: number; y: number; k: number }, box: Box, free: Box): { x: number; y: number; k: number } {
  const wide = free.right - free.left, tall = free.bottom - free.top;
  if (wide <= 0 || tall <= 0) return cam;
  const k = Math.min(cam.k, wide / Math.max(1, box.right - box.left), tall / Math.max(1, box.bottom - box.top)), mid = middleOf(free);
  // what stood in the middle stays there while it steps back
  const x = mid[0] - (mid[0] - cam.x) / cam.k * k, y = mid[1] - (mid[1] - cam.y) / cam.k * k;
  const push = (from: number, to: number, low: number, high: number) => (from < low ? low - from : to > high ? high - to : 0);
  return { k, x: x + push(box.left * k + x, box.right * k + x, free.left, free.right), y: y + push(box.top * k + y, box.bottom * k + y, free.top, free.bottom) };
}
