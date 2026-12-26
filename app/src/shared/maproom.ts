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
/** An arrow from the edge of one box to the edge of another, in one line. */
export function arrowLine(a: Box, b: Box): number[] {
  const [ax, ay] = middleOf(a), [bx, by] = middleOf(b), dx = bx - ax, dy = by - ay, long = Math.hypot(dx, dy) || 1;
  const part = (o: Box) => Math.min(.48, Math.min((o.right - o.left) / 2 / (Math.abs(dx) || 1e-6), (o.bottom - o.top) / 2 / (Math.abs(dy) || 1e-6)) + 6 / long);
  const p = [ax + dx * part(a), ay + dy * part(a)] as const, q = [bx - dx * part(b), by - dy * part(b)] as const, way = Math.atan2(dy, dx), side = (turn: number) => [q[0] - Math.cos(way + turn) * 18, q[1] - Math.sin(way + turn) * 18] as const;
  return [...Array.from({ length: 13 }, (_, i) => [p[0] + (q[0] - p[0]) * i / 12, p[1] + (q[1] - p[1]) * i / 12] as const), side(.5), q, side(-.5)].flatMap(([x, y]) => [Math.round(x), Math.round(y)]);
}
