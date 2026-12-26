import type { Spot } from '../shared/partmap';
import { arrowLine, type Box } from '../shared/maproom';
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
const card = ([x, y]: Spot): Box => ({ left: x, top: y, right: x + CARD.wide, bottom: y + CARD.high });
/** An arrow from the edge of one card to the edge of another, with a light bend, or a larger one when other cards lie between them. */
export function arrowTo(from: Spot, to: Spot, others: readonly Spot[] = []): string {
  const line = arrowLine(card(from), card(to), others.map(card));
  return Array.from({ length: line.length / 2 }, (_, i) => `${i ? 'L' : 'M'}${line[i * 2]} ${line[i * 2 + 1]}`).join('');
}
