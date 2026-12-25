interface Spot { x: number; y: number }

/** One line the person drew on the board. `on`: it belongs to that thought and moves with it, and its points are counted from there. `ring`: it goes round thoughts. */
export interface Mark { id: string; line: number[]; on?: string; ring?: true }
export const MOST_MARKS = 200, MOST_POINTS = 300;
export interface Lying extends Spot { id: string; wide: number; tall: number }
export type Meant = { as: 'ring'; ids: string[] } | { as: 'tie'; a: string; b: string } | { as: 'ink'; on?: string };

const inside = (p: Spot, c: Lying, air = 0) => p.x > c.x - air && p.x < c.x + c.wide + air && p.y > c.y - air && p.y < c.y + c.tall + air;
const round = (p: Spot, line: Spot[]) => line.reduce((is, a, i) => { const b = line[(i || line.length) - 1]!; return (a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !is : is; }, false);
/** What somebody means with a line: round one or more thoughts, from one to another, or just a drawing. A small circle inside a card is a drawing on it. */
export function meant(line: Spot[], cards: Lying[]): Meant {
  const first = line[0]!, last = line.at(-1)!, xs = line.map((p) => p.x), ys = line.map((p) => p.y);
  const wide = Math.max(...xs) - Math.min(...xs), tall = Math.max(...ys) - Math.min(...ys);
  // nobody ends a circle just where it began
  if (Math.hypot(last.x - first.x, last.y - first.y) < Math.max(60, Math.hypot(wide, tall) * 0.35)) {
    const ids = cards.filter((c) => wide > c.wide * 0.75 && tall > c.tall * 0.55 && round({ x: c.x + c.wide / 2, y: c.y + c.tall / 2 }, line)).map((c) => c.id);
    if (ids.length) return { as: 'ring', ids };
  }
  const at = (p: Spot) => cards.findLast((c) => inside(p, c, 8))?.id, [a, b] = [at(first), at(last)];
  if (a && b && a !== b) return { as: 'tie', a, b };
  const most = cards.map((c) => ({ id: c.id, n: line.filter((p) => inside(p, c, 8)).length })).sort((x, y) => y.n - x.n)[0];
  return { as: 'ink', ...(most && most.n * 2 >= line.length ? { on: most.id } : {}) };
}
/** The thoughts a line goes round now: one can be taken out again. */
export const ringed = (m: Mark, cards: Lying[]) => { const line = pointsOf(m); return cards.filter((c) => round({ x: c.x + c.wide / 2, y: c.y + c.tall / 2 }, line)).map((c) => c.id); };
export const pointsOf = (m: Pick<Mark, 'line'>, from: Spot = { x: 0, y: 0 }): Spot[] => Array.from({ length: m.line.length / 2 }, (_, i) => ({ x: m.line[i * 2]! + from.x, y: m.line[i * 2 + 1]! + from.y }));
/** Small enough to keep, and counted from the card it belongs to. */
export function toLine(line: Spot[], from: Spot = { x: 0, y: 0 }): number[] {
  const every = Math.max(1, line.length / MOST_POINTS);
  return Array.from({ length: Math.min(line.length, MOST_POINTS) }, (_, i) => line[Math.min(line.length - 1, Math.round(i * every))]!).flatMap((p) => [Math.round(p.x - from.x), Math.round(p.y - from.y)]);
}
export const pathOf = (line: Spot[]) => line.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('');
