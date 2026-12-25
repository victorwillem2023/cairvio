import type { Drawer } from './draw';

const LETTERS = ['A', 'B', 'C'] as const;

/**
 * The first looks of a new project are drawn by three agents at the same time, each one look. One agent that draws all three
 * gives each a third of its care, and takes three times as long.
 */
export const apart = (draw: Drawer): Drawer => async (w) => {
  if (!w.looks || w.engine || !w.three) return draw(w);
  const there = new Set<string>(), done = new Set<string>();
  const say = () => { if (!w.stop.signal.aborted) w.doing(done.size ? `${done.size} of 3 looks ${done.size > 1 ? 'are' : 'is'} finished` : there.size ? 'Looking at the first drawings, and making them better' : 'Three looks are being drawn at the same time'); };
  say();
  const ends = await Promise.allSettled(LETTERS.map(async (only) => {
    await draw({ ...w, only, doing: () => {}, show: async (s) => { const shots = await w.show(s); there.add(only); say(); return shots; } });
    done.add(only);
    say();
  }));
  // the looks that came stay, and the person hears why one is missing
  const failed = ends.find((e) => e.status === 'rejected');
  if (failed) throw failed.reason;
};
