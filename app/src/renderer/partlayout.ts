import type { Spot } from '../shared/partmap';
import type { Area } from './useCamera';

/** A card on the map, and the room around it. */
export const CARD = { wide: 172, high: 116 };
const W = CARD.wide + 22, H = CARD.high + 24, GAP = 84, HEAD = 92;
interface Lies { key: string; kind: string }

export const areaOf = (spots: Spot[]): Area | null => (spots.length ? { left: Math.min(...spots.map((s) => s[0])), top: Math.min(...spots.map((s) => s[1])), right: Math.max(...spots.map((s) => s[0])) + CARD.wide, bottom: Math.max(...spots.map((s) => s[1])) + CARD.high } : null);
const touch = (a: Area, b: Area) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** The frame of a group reaches a little beyond its cards. */
const framed = (a: Area): Area => ({ left: a.left - 24, top: a.top - 52, right: a.right + 24, bottom: a.bottom + 24 });

/** All groups beside and below each other. Of a few widths the one that shows largest in a window wins. */
function fresh(groups: Lies[][]): Record<string, Spot> {
  let best = { fits: 0, out: {} as Record<string, Spot> };
  for (let wide = 760; wide < 760 + 80 * 40; wide += 160) for (const shape of [.8, 1.25, 2, 3.2]) {
    const out: Record<string, Spot> = {};
    let x = 0, y = 0, high = 0, right = 0;
    for (const l of groups) {
      const columns = Math.max(1, Math.ceil(Math.sqrt(l.length * shape))), w = Math.min(columns, l.length) * W;
      if (x && x + w > wide) { x = 0; y += high + HEAD; high = 0; }
      // a row and a column shift a little, so it looks laid down and not like a table
      l.forEach(({ key }, i) => { const c = i % columns, r = Math.floor(i / columns); out[key] = [x + c * W + (r % 2) * 14, y + r * H + (c % 2) * 12]; });
      x += w + GAP; right = Math.max(right, x - GAP); high = Math.max(high, Math.ceil(l.length / columns) * H);
    }
    const fits = Math.min(1100 / right, 600 / (y + high));
    if (fits > best.fits) best = { fits, out };
  }
  return best.out;
}

/** Of a group only the last ones are looked beside: a new part goes near them, and a big group stays quick. */
const NEAR = 60, MANY = 4;
/** A place for one new part, next to its own group where nothing else lies. */
function beside(kind: string, all: readonly Lies[], at: Record<string, Spot>): Spot {
  const there = all.flatMap((p) => (at[p.key] ? [{ kind: p.kind, spot: at[p.key]! }] : [])), mates = there.filter((p) => p.kind === kind).map((p) => p.spot), cards = there.map((p) => areaOf([p.spot])!);
  const everything = areaOf(there.map((p) => p.spot));
  if (!everything) return [0, 0];
  const mine = areaOf(mates);
  if (!mine) return (everything.right - everything.left) / (everything.bottom - everything.top) > 1.6 ? [everything.left, everything.bottom + HEAD] : [everything.right + GAP, everything.top];
  const others = [...new Set(there.map((p) => p.kind))].filter((k) => k !== kind).map((k) => framed(areaOf(there.filter((p) => p.kind === k).map((p) => p.spot))!));
  const free = mates.slice(-NEAR).flatMap(([x, y]): Spot[] => [[x + W, y], [x, y + H], [x - W, y]]).filter((s) => { const a = areaOf([s])!; return !cards.some((c) => touch(a, c)); });
  const cost = (s: Spot) => { const a = areaOf([...mates, s])!; return Math.max((a.right - a.left) / 1.5, a.bottom - a.top) * 10 + (others.some((o) => touch(framed(a), o)) ? 1e6 : 0) + s[1] / 100 + s[0] / 1000; };
  return free.sort((a, b) => cost(a) - cost(b))[0] ?? [mine.left, mine.bottom + 24];
}

/** Every part a place. Who has one keeps it. Null: everybody had one already. */
export function placed(parts: readonly Lies[], at: Readonly<Record<string, Spot>>, kinds: readonly string[]): Record<string, Spot> | null {
  const missing = parts.filter((p) => !at[p.key]);
  if (!missing.length) return null;
  const rank = (k: string) => { const i = kinds.indexOf(k); return i < 0 ? kinds.length : i; };
  // so many at once that the few that lie there would only be in the way
  if (missing.length >= (parts.length - missing.length) * MANY) return fresh([...new Set(parts.map((p) => p.kind))].sort((a, b) => rank(a) - rank(b)).map((k) => parts.filter((p) => p.kind === k)));
  const all: Record<string, Spot> = { ...at }, found: Record<string, Spot> = {};
  for (const p of missing) found[p.key] = all[p.key] = beside(p.kind, parts, all);
  return found;
}
