import type { Start } from '../shared/types';
import { neededBy, planned } from '../engine/drawing-needed';
import type { Session } from '../engine/session';
import type { Store } from '../engine/store';
import type { Studio } from '../engine/studio';

/** Throws a drawing away, by the person or because they did on another computer, and lets go of it in the work that was drawn in it. */
export function droppingOf(n: { studio: Studio; starts: () => Start[]; store: () => Store; sessionOf: (id: string) => Session }) {
  return {
    needed: (id: string): string | null => { const d = n.studio.find(id); return d ? neededBy(d, n.starts(), n.store().sessions) : null; },
    drop: (id: string): void => {
      n.studio.drop(id);
      for (const { id: work } of planned(id, n.store().sessions)) { const s = n.sessionOf(work); delete s.info.concepts; void s.load().then(() => s.show()); }
    },
  };
}
