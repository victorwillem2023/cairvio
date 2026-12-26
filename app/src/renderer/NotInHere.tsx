import { useEffect, useState } from 'react';
import type { Newer } from '../shared/types';

const { cairvio } = window;

/** Beside an app that opened from the project: which newer work it doesn't show, and the way there. `now`: it is looked up again when this changes. */
export function NotInHere({ session, now, onSession }: { session: string; now: string; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Newer[]>([]);
  useEffect(() => { let here = true; void cairvio.live.newer(session).then((n) => { if (here) setAll(n); }, () => undefined); return () => { here = false; }; }, [session, now]);
  const [last] = all;
  if (!last) return null;
  return <p><strong>This is your app without the newest work.</strong> {all.length === 1 ? `What “${last.title}” changed isn’t in your project yet.` : `What “${last.title}” and ${all.length - 1} more changed isn’t in your project yet.`} <button className="button small" onClick={() => onSession(last.id)}>Open that one</button></p>;
}
