import type { Sign } from './spoken';

// Signs that are asked for out loud. Each is one line without lifting the pencil, so it is kept and drawn like a line by hand.

interface P { x: number; y: number }
const along = (all: [number, number][], each = 8): P[] => all.flatMap(([x, y], i) => { const [a, b] = all[i - 1] ?? [x, y]; return i ? Array.from({ length: each }, (_, n) => ({ x: a + ((x - a) * (n + 1)) / each, y: b + ((y - b) * (n + 1)) / each })) : [{ x, y }]; });
const turn = (n: number, at: (part: number) => [number, number]): P[] => Array.from({ length: n + 1 }, (_, i) => { const [x, y] = at(i / n); return { x, y }; });
/** In a box of one by one. */
const SHAPES: Record<Sign, () => P[]> = {
  cross: () => along([[0, 0], [1, 1], [.5, .5], [1, 0], [0, 1]]),
  'line under': () => turn(30, (t) => [t, .5 + .5 * Math.sin(t * 9) * (1 - t)]),
  star: () => along([[.2, 1], [.5, 0], [.8, 1], [0, .38], [1, .38], [.2, 1]]),
  heart: () => turn(48, (t) => { const a = Math.PI + t * Math.PI * 2; return [.5 + .5 * Math.sin(a) ** 3, .45 - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 32]; }),
  tick: () => along([[0, .55], [.35, 1], [1, 0]]),
  'question mark': () => [...turn(24, (t): [number, number] => { const a = Math.PI + t * Math.PI * 1.55; return [.5 + .36 * Math.cos(a), .3 + .28 * Math.sin(a)]; }), ...along([[.5, .62], [.5, .8]], 4), ...turn(8, (t): [number, number] => [.5 + .04 * Math.sin(t * 6.3), .96 - .04 * Math.cos(t * 6.3)])],
  arrow: () => along([[0, .5], [1, .5], [.65, .15], [1, .5], [.65, .85]]),
  square: () => along([[0, 0], [1, .02], [.98, 1], [.01, .98], [0, -.03]]),
  circle: () => turn(40, (t) => { const a = -2 + t * Math.PI * 2.12; return [.5 + .5 * Math.cos(a) * (1 + t * .06), .5 + .5 * Math.sin(a) * (1 + t * .06)]; }),
};
interface Card { wide: number; tall: number }
/** Where a sign stands on a card, counted from the corner of the card. A cross goes through all of it, a line under it, and the rest stands small in a corner. */
export function signLine(sign: Sign, { wide, tall }: Card): number[] {
  const small = Math.min(46, tall * .4), box = sign === 'cross' ? [wide * .08, tall * .1, wide * .84, tall * .8] : sign === 'line under' ? [wide * .08, tall - 12, wide * .84, 8] : [wide - small - 14, tall - small - 12, small, small];
  return SHAPES[sign]().flatMap((p) => [Math.round(box[0]! + p.x * box[2]!), Math.round(box[1]! + p.y * box[3]!)]);
}
/** A little loose round a card, as a hand would. */
export const ringLine = ({ wide, tall }: Card): number[] => SHAPES.circle().flatMap((p) => [Math.round(wide / 2 + (p.x - .5) * wide * 1.36), Math.round(tall / 2 + (p.y - .5) * tall * 1.6)]);
/** A drawing of 100 by 100, in a box of this size. */
export const fitted = (line: number[], x: number, y: number, size: number) => line.map((n, i) => Math.round((i % 2 ? y : x) + (n / 100) * size));
