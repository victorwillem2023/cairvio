import type { Drawing, SessionInfo, Start } from '../shared/types';

/** The work whose plan was drawn in it. That goes on without the drawing, and can be drawn anew. */
export const planned = (id: string, sessions: SessionInfo[]): SessionInfo[] => sessions.filter((s) => s.concepts?.drawing === id && !s.concepts.by && !s.concepts.picked);

/** Why a drawing can't be thrown away yet: a new project or some work still waits for the person to pick one of it. Null: nothing does. */
export function neededBy(d: Drawing, starts: Start[], sessions: SessionInfo[]): string | null {
  // one that came to nothing helps nobody
  if (!d.rounds.some((r) => r.versions.length)) return null;
  if (starts.some((s) => s.drawing === d.id && !s.taste)) return 'The project you are starting still needs this drawing. Finish choosing its look there first.';
  const waits = sessions.find((s) => s.concepts?.by && s.concepts.drawing === d.id && !s.concepts.picked && !s.closed && !s.landed);
  return waits ? `“${waits.title}” still waits for you to pick one of these. Pick one there first.` : null;
}
