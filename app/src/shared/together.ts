import { isMoved } from './partcode';
import { isBack, stageOf, usesOf, type Meet, type NextVersion, type Piece } from './rounds';

// What happens when two parts meet. Which ones meet is read from what every part uses, each time. Only the answer is written down, on one page.

/** What a player does and what runs below. A place or a person is where such parts meet. */
const RULES = new Set(['mechanic', 'system', 'action']);
/** A group that may say its parts can meet other rules. */
export interface MeetGroup { key: string; meets?: true }
/** Whether a part can meet others: built-in rules, or an own group set to meet. */
export const isRule = (p: Piece, groups: readonly MeetGroup[] = []) => RULES.has(p.kind) || groups.some((g) => g.key === p.kind && g.meets === true);

export interface Pair {
  id: string; a: Piece; b: Piece;
  /** The parts that use both, so there somebody meets the two. */
  via: Piece[];
  /** One of them uses the other. */
  direct: boolean;
  meet?: Meet;
  /** The page with the answer, or where a first one goes. */
  holder: string;
  /** Opened again after the answer was given. */
  old: Piece[];
  /** Their code holds something else than when the answer was given. That alone doesn't make it wrong. */
  moved: Piece[];
}
export const pairId = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`);

export interface Pairs { rules: Piece[]; pairs: Pair[]; /** Answers about a part that is gone. */ left: { holder: Piece; meet: Meet }[] }
export function pairsOf(pieces: readonly Piece[], groups: readonly MeetGroup[] = []): Pairs {
  const of = new Map(pieces.map((p) => [p.key, p])), found = new Map<string, Pair>(), left: Pairs['left'] = [];
  const rule = (p: Piece) => isRule(p, groups);
  const holds = (a: Piece, b: Piece) => { const seen = new Set<string>(); for (let up = b.within; up && !seen.has(up); up = of.get(up)?.within) { if (up === a.key) return true; seen.add(up); } return false; };
  const pair = (x: Piece, y: Piece): Pair | null => {
    const id = pairId(x.key, y.key), had = found.get(id);
    if (had) return had;
    // one that stands in the other is a piece of it, and meets it always
    if (x.key === y.key || holds(x, y) || holds(y, x)) return null;
    const [a, b] = x.key < y.key ? [x, y] : [y, x], now: Pair = { id, a, b, via: [], direct: false, holder: a.key, old: [], moved: [] };
    found.set(id, now);
    return now;
  };
  for (const p of pieces) {
    const its = usesOf(p).flatMap((k) => { const u = k === p.key ? undefined : of.get(k); return u && rule(u) ? [u] : []; });
    its.forEach((x, i) => { for (const y of its.slice(0, i)) pair(x, y)?.via.push(p); if (rule(p)) { const now = pair(p, x); if (now) now.direct = true; } });
  }
  for (const p of pieces) for (const m of p.meets ?? []) {
    const other = of.get(m.with), now = other && pair(p, other);
    if (!other) left.push({ holder: p, meet: m });
    // an agent can have written one on the other page too: the newest counts
    if (!now || (now.meet && now.meet.at >= m.at)) continue;
    now.meet = m; now.holder = p.key;
    now.old = [p, other].filter((x) => x.rounds.some((r, i) => i > 0 && r.at > m.at && isBack(x.rounds[i - 1]!.step, r.step)));
    now.moved = [p, other].filter((x, i) => m.prints?.[i] !== '-' && isMoved(m.prints?.[i], x.real));
  }
  return { rules: pieces.filter(rule), pairs: [...found.values()], left };
}

export type Kind = 'bad' | 'old' | 'open' | 'done';
export const kindOf = (p: Pair): Kind => (!p.meet ? 'open' : p.old.length ? 'old' : p.meet.how === 'bad' ? 'bad' : 'done');
/** Any two, also when nothing brings them together yet. */
export const pairOf = (now: Pairs, x: Piece, y: Piece): Pair => now.pairs.find((p) => p.id === pairId(x.key, y.key)) ?? { id: pairId(x.key, y.key), a: x.key < y.key ? x : y, b: x.key < y.key ? y : x, via: [], direct: false, holder: x.key < y.key ? x.key : y.key, old: [], moved: [] };
/** What is worth a thought first: what goes wrong, an answer that may be over, and then what meets most. The next version goes before the rest. */
export function inOrder(pairs: readonly Pair[], next: NextVersion | null): Pair[] {
  const chosen = new Set(next?.parts.map((p) => p.key)), rank: Record<Kind, number> = { bad: 3, old: 2, open: 1, done: 0 };
  const score = (p: Pair) => rank[kindOf(p)] * 1e6 + (chosen.has(p.a.key) && chosen.has(p.b.key) ? 1e5 : 0) + p.via.length * 100 + (p.direct ? 10 : 0) + Math.max(0, stageOf(p.a.step)) + Math.max(0, stageOf(p.b.step));
  return pairs.map((p) => ({ p, s: score(p) })).sort((x, y) => y.s - x.s || (x.p.id < y.p.id ? -1 : 1)).map((x) => x.p);
}

/** So many rules before it is worth a view of its own. A guess, not tested with anyone. */
export const ENOUGH_RULES = 5;
/** A pair that somebody can meet already, and nobody said what happens then. */
export function worthAsking(pieces: readonly Piece[], next: NextVersion | null, groups: readonly MeetGroup[] = []): Pair | undefined {
  const { rules, pairs } = pairsOf(pieces, groups);
  return rules.length < ENOUGH_RULES ? undefined : inOrder(pairs, next).find((p) => !p.meet && p.via.length && stageOf(p.a.step) > 0 && stageOf(p.b.step) > 0);
}
/** The rules that meet others most, for a square that still fits on a screen. */
export function busiest(now: Pairs, most: number): Piece[] {
  const n = new Map<string, number>();
  for (const p of now.pairs) for (const x of [p.a, p.b]) n.set(x.key, (n.get(x.key) ?? 0) + p.via.length + 1 + (p.meet ? 5 : 0));
  const top = new Set([...now.rules].sort((a, b) => (n.get(b.key) ?? 0) - (n.get(a.key) ?? 0)).slice(0, most).map((p) => p.key));
  return now.rules.filter((p) => top.has(p.key));
}
