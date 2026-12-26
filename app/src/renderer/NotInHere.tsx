import { useEffect, useState } from 'react';
import type { NotIn } from '../shared/types';
import { said } from './Notes';

const { cairvio } = window;

/** Beside an app that opened from the project: what it doesn't show, and the way there. `now`: it is looked up again when this changes. */
export function NotInHere({ session, project, now, onSession }: { session: string; project: string; now: string; onSession: (id: string) => void }) {
  const [not, setNot] = useState<NotIn | null>(null), [again, setAgain] = useState(0), [why, setWhy] = useState('');
  useEffect(() => { let here = true; void cairvio.live.notIn(session).then((n) => { if (here) setNot(n); }, () => undefined); return () => { here = false; }; }, [session, now, again]);
  /** The same talk comes up to date when that can be, and otherwise there is a new one. */
  const newest = async () => {
    setWhy('');
    try { const id = await cairvio.live.begin(project); if (id !== session) { onSession(id); return; } await cairvio.app.open(session); setAgain((n) => n + 1); } catch (e) { setWhy(said(e)); }
  };
  if (!not || !(not.old || not.work.length || not.open)) return null;
  const { old, work: [last, ...more], open } = not, to = (at: { id: string; title: string }) => <button className="button small" onClick={() => onSession(at.id)}>Open “{at.title}”</button>;
  return (
    <>
      <p><strong>This app doesn’t have everything.</strong></p>
      {old && <p>Something was saved in your project after it opened. <button className="button small" onClick={() => void newest()}>Open the newest</button></p>}
      {last && <p>What “{last.title}”{more.length > 0 && ` and ${more.length} more`} changed isn’t in your project yet. {to(last)}</p>}
      {open && <p>Something in your project’s folder isn’t saved yet, so it isn’t in here.{open.by && <> “{open.by.title}” worked there. {to(open.by)}</>}</p>}
      {why && <p className="red" role="alert">{why}</p>}
    </>
  );
}
