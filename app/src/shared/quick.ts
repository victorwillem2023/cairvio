import type { Quick, QuickKeep, QuickLook, QuickWay, Start } from './types';

/** So many versions still stand beside each other. */
export const MOST_VERSIONS = 4;

/** The start has all it needs for its first cards: a look the person picked, or a first version they build on. */
export const isSettled = (s: Pick<Start, 'taste' | 'quick'>) => Boolean(s.taste || s.quick?.end);
/** The person is still trying versions out: no plan, no promises and no review yet. */
export const isPlaying = (s: Pick<Start, 'quick'>) => Boolean(s.quick && !s.quick.end);

export const wayOfLook = (l: QuickLook): QuickWay => l.way ?? l.advice;
/** What the app must keep doing: only what the person said, liked or chose to keep. */
export const promisesIn = (l: QuickLook): QuickKeep[] => [
  ...l.keeps.filter((k) => !k.off),
  ...l.extras.filter((e) => e.choice === 'keep').map((e): QuickKeep => ({ id: e.id, say: e.say, from: 'kept' })),
];
export const BY: Record<QuickKeep['from'], string> = { said: 'You said this', liked: 'You liked this', kept: 'You kept this' };

/** Where the making of a first version stands, in a few words for the sidebar. */
export function whereQuick(q: Quick, busy: boolean): string {
  if (q.end) return 'The first cards';
  if (q.going) return 'Saving your version';
  if (q.look?.open) return q.look.busy ? 'Looking at your version' : 'Build on this';
  if (!q.versions.length) return 'Not made yet';
  return busy ? (q.versions.length > 1 ? 'Making another version' : 'Making a first version') : 'Playing with it';
}
