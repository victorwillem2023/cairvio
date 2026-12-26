import type { Spot } from '../shared/partmap';
import { CARD } from './partlayout';

// Lines on the map that nobody drew by hand: a script draws them round or between the cards, a little loose, as a hand would.

const middle = ([x, y]: Spot) => ({ x: x + CARD.wide / 2, y: y + CARD.high / 2 });
const n = (v: number) => Math.round(v * 10) / 10;
/** A circle round one card. It goes on a little past where it began, as nobody closes one neatly. */
export function circleRound(spot: Spot): string {
  const { x, y } = middle(spot), wide = CARD.wide * .68, high = CARD.high * .8, steps = 40;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const part = i / steps, a = -2 + part * Math.PI * 2.12, off = 1 + .05 * Math.sin(a * 2 + 1) + part * .05;
    return `${i ? 'L' : 'M'}${n(x + Math.cos(a) * wide * off)} ${n(y + Math.sin(a) * high * off)}`;
  }).join('');
}
/** An arrow from the edge of one card to the edge of another, with a light bend. */
export function arrowTo(from: Spot, to: Spot): string {
  const a = middle(from), b = middle(to), dx = b.x - a.x, dy = b.y - a.y, long = Math.hypot(dx, dy) || 1;
  /** So much of the way lies on the card itself. */
  const over = Math.min(.45, Math.min(CARD.wide / 2 / (Math.abs(dx) || 1e-6), CARD.high / 2 / (Math.abs(dy) || 1e-6)) + 8 / long);
  const p = { x: a.x + dx * over, y: a.y + dy * over }, q = { x: b.x - dx * over, y: b.y - dy * over }, bend = Math.min(30, long * .1), c = { x: (p.x + q.x) / 2 - dy / long * bend, y: (p.y + q.y) / 2 + dx / long * bend };
  const way = Math.atan2(q.y - c.y, q.x - c.x), head = (turn: number) => `${n(q.x - Math.cos(way + turn) * 18)} ${n(q.y - Math.sin(way + turn) * 18)}`;
  return `M${n(p.x)} ${n(p.y)}Q${n(c.x)} ${n(c.y)} ${n(q.x)} ${n(q.y)}M${head(.5)}L${n(q.x)} ${n(q.y)}L${head(-.5)}`;
}
