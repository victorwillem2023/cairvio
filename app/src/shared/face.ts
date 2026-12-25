import type { Drawing, Version } from './types';

/** The version that stands for a whole drawing, wherever it is shown small: the one the person picked, and before that the newest. */
export function faceOf(d: Drawing): Version | undefined {
  return (d.picked ? d.rounds.flatMap((r) => r.versions).find((v) => v.id === d.picked) : undefined) ?? d.rounds.findLast((r) => r.versions.length)?.versions[0];
}

/** Whether a version can't be used yet: a change to it is being drawn. Three others that are still coming never hold it up. */
export const waitsFor = (d: Drawing, version: string): boolean => {
  const last = d.rounds.at(-1);
  return d.state === 'drawing' && !!last && !last.three && last.from === version;
};
