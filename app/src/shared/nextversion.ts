import { isOld } from './partmap';
import { leaning, names, PART_STEPS, stageOf, usedBy, usesOf, type NextVersion, type PartStep, type Piece } from './rounds';

// The next version is a choice: a few parts, and how far each has to come. How far they are is read from the parts, so it isn't kept anywhere.

export interface Standing { p: Piece; to: PartStep; ready: boolean }
export interface NextNow {
  rows: Standing[];
  /** What the version leans on and nobody chose, while it is still a dream or a try. */
  missing: Piece[];
  /** Chosen, and thrown away since. */
  gone: string[];
  /** So many, that it is wise to leave some out: these are the ones that nothing else in it needs, the furthest from ready first. */
  spare: Piece[];
}
/** From this many on it asks what can wait. A guess, not tested with anyone. */
export const MANY_PARTS = 8;
/** What a part has to reach when nobody said more: made, and ready for somebody to try. */
export const ENOUGH: PartStep = 'test';

export function standing(pieces: readonly Piece[], next: NextVersion | null): NextNow {
  const of = new Map(pieces.map((p) => [p.key, p])), chosen = new Set(next?.parts.map((p) => p.key));
  const rows = (next?.parts ?? []).flatMap(({ key, step }): Standing[] => { const p = of.get(key); return p ? [{ p, to: step, ready: stageOf(p.step) >= 0 && stageOf(p.step) >= stageOf(step) && !isOld(pieces, p) }] : []; });
  const missing = [...new Set(rows.flatMap((r) => usesOf(r.p)))].flatMap((k) => { const p = of.get(k); return p && !chosen.has(k) && stageOf(p.step) < 2 ? [p] : []; });
  const spare = rows.length < MANY_PARTS ? [] : rows.filter((r) => !r.ready && !usedBy(pieces, r.p.key).some((u) => chosen.has(u.key))).sort((a, b) => stageOf(a.p.step) - stageOf(b.p.step)).map((r) => r.p);
  return { rows, missing, gone: (next?.parts ?? []).filter((x) => !of.has(x.key)).map((x) => x.key), spare };
}

/** A few to begin with: what the person does in it that most leans on, or what is furthest. */
export function toBegin(pieces: readonly Piece[], most = 5): Piece[] {
  const doing = pieces.filter((p) => !p.within && (p.kind === 'mechanic' || p.kind === 'action')), from = doing.length >= 2 ? doing : pieces.filter((p) => !p.within);
  return from.map((p) => ({ p, score: leaning(pieces, p.key).length * 2 + usesOf(p).length + Math.max(0, stageOf(p.step)) * 3 })).sort((a, b) => b.score - a.score).slice(0, most).map((x) => x.p);
}
export const withPart = (next: NextVersion | null, key: string, to: PartStep = ENOUGH): NextVersion => ({ name: next?.name ?? '', why: next?.why ?? '', parts: [...(next?.parts ?? []).filter((p) => p.key !== key), { key, step: to }] });
export const without = (next: NextVersion, keys: readonly string[]): NextVersion => ({ ...next, parts: next.parts.filter((p) => !keys.includes(p.key)) });
/** What can be asked of a part in it: nobody has to reach a dream. */
export const TARGETS = PART_STEPS.slice(2);
export const sayMany = (now: NextNow) => (now.spare.length ? `${now.rows.length} parts have to be ready at the same time. Nothing else in it needs ${names(now.spare)}, so ${now.spare.length === 1 ? 'that one' : 'those'} could wait.` : now.rows.length >= MANY_PARTS ? `${now.rows.length} parts have to be ready at the same time. Is there one that can wait?` : '');
