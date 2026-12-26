import { useEffect, useState } from 'react';
import type { Newer } from '../shared/types';

const { cairvio } = window;

/** Beside an app that opened from the project: which newer work it doesn't show, and the way there. `now`: it is looked up again when this changes. */
export function NotInHere({ session, now, onSession }: { session: string; now: string; onSession: (id: string) => void }) {
  const [all, setAll] = useState<(Newer | null)[]>([]);
  useEffect(() => { let here = true; void cairvio.live.newer(session).then((n) => { if (here) setAll(n); }, () => undefined); return () => { here = false; }; }, [session, now]);
  const [last] = all, more = all.length - 1;
  if (last === undefined) return null;
  return <p><strong>This is your app as it was last saved.</strong> {last === null ? 'Something changed in your project’s folder after that, and it isn’t saved yet, so it isn’t in here.' : `What “${last.title}”${more ? ` and ${more} more` : ''} changed isn’t in it yet.`}{last && <> <button className="button small" onClick={() => onSession(last.id)}>Open that one</button></>}</p>;
}
