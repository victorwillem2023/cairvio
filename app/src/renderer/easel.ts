import { madeFrom } from '../shared/starting';
import type { Drawing, Round, Version } from '../shared/types';

/** The round a version was drawn in. */
export const roundWith = (d: Drawing, version: string) => d.rounds.find((r) => r.versions.some((v) => v.id === version))?.id;

/** The newest round that is no news anymore when the easel opens. A change that is still being drawn is: it comes into view when it is there. */
export function openedOn(d: Drawing): string | undefined {
  return d.rounds.findLast((r) => r.three || r.versions.length)?.id;
}

/** What comes into view by itself: three beside each other at once, a change as soon as there is something of it to see. */
export function comesUp(d: Drawing, seen: string | undefined): { round: string; version: string | null } | null {
  const last = d.rounds.at(-1);
  if (!last || last.id === seen) return null;
  if (last.three) return { round: last.id, version: null };
  return last.versions[0] ? { round: last.id, version: last.versions[0].id } : null;
}

const holds = (d: Drawing, id: string) => d.rounds.find((r) => r.versions.some((v) => v.id === id));
/** The look a version goes back to: the one it was made from, and what that was made from. */
export function originOf(d: Drawing, version: string): string {
  let first = version;
  for (let r = holds(d, first); r?.from && holds(d, r.from); r = holds(d, first)) first = r.from;
  return first;
}
/** A version and everything that was made from it, the original first: one step for each change, and one for each three together. */
export function around(d: Drawing, version: string): { round: Round; version?: Version }[] {
  const first = originOf(d, version), start = holds(d, first);
  if (!start) return [];
  return [{ round: start, version: start.versions.find((v) => v.id === first)! }, ...madeFrom(d, first).map((round) => (round.three ? { round } : { round, version: round.versions[0]! }))];
}
