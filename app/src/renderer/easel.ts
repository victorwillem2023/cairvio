import type { Drawing } from '../shared/types';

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
