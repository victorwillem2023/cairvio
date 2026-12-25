import type { Drawer } from './draw';
import { ON_BOARD } from '../shared/feel';

const LETTERS = ['A', 'B', 'C'] as const;

/**
 * The first looks of a new project are drawn by three agents at the same time, each one look. One agent that draws all three
 * gives each a third of its care, and takes three times as long.
 */
export const apart = (draw: Drawer): Drawer => async (w) => {
  if (!w.looks || !w.three) return draw(w);
  // they thought it out on a board: one design, made of what they kept, also for a game in an engine
  if (w.words.includes(ON_BOARD)) { w.doing('Bringing together what you kept'); return draw({ ...w, only: 'A' }); }
  if (w.engine) return draw(w);
  const there = new Set<string>(), done = new Set<string>();
  let failed: unknown;
  const say = () => {
    if (w.stop.signal.aborted) return;
    const goes = done.size ? `${done.size} of 3 looks ${done.size > 1 ? 'are' : 'is'} finished` : there.size ? 'Looking at the first drawings, and making them better' : 'Three looks are being drawn at the same time';
    w.doing(failed ? `One look didn’t work out, the others go on. ${goes}` : goes);
  };
  say();
  await Promise.all(LETTERS.map(async (only) => {
    // each has a stop of its own, so one that takes too long doesn't end the others
    const stop = new AbortController(), all = () => stop.abort();
    if (w.stop.signal.aborted) all(); else w.stop.signal.addEventListener('abort', all);
    try {
      await draw({ ...w, only, stop, doing: () => {}, show: async (s) => { const shots = await w.show(s); there.add(only); say(); return shots; } });
      if (stop.signal.aborted) throw Error('It was stopped.');
      done.add(only);
    } catch (e) { failed ??= stop.signal.aborted && !w.stop.signal.aborted ? Error('It took too long.') : e; } finally { w.stop.signal.removeEventListener('abort', all); }
    say();
  }));
  // the looks that came stay, and the person hears why one is missing
  if (failed) throw failed;
};
