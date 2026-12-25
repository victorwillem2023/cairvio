import { readAfar } from './afar';
import { heardAfar, lostAfar, type Timeline } from './timeline';

/** At the end of a turn: the checks can have written what they found to a file that the agent only looked at by half. `running`: something still goes on behind the talk. */
export function hearAfar(t: Timeline, folders: string[], running: boolean): Timeline {
  if (!t.afar) return t;
  const said = t.afar.stale ? null : readAfar(t.afar, folders);
  return said ? heardAfar(t, said) : running ? t : lostAfar(t);
}
