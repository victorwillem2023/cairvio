import type { Lap } from '../shared/types';
import type { Running, Timeline } from './timeline';
import type { Work } from './work';

/** The step the agent is at, and what still counts for the code as it is now. */
export function roundNow(t: Timeline, work: Work): Lap {
  const review = t.items.findLast((it) => it.kind === 'review');
  // after a commit nobody looks at the folder anymore, so only the agent's own steps tell
  const kept = t.stages.includes('commit'), read = review?.kind === 'review' && review.rounds.at(-1)?.result === 'ready';
  return { ...(t.at ? { at: t.at } : {}), checks: kept ? t.fresh : t.stages.includes('check') && work.checkedNow, review: read && (kept ? t.reviewed : !work.outdated) };
}

/** Whether the work is being committed right now. Main comes into its folder then, and that is no change of this work: what was proven before stays about the same code. */
export const commits = (running: Running) => [...running.values()].some((c) => c.command?.stage === 'commit');
