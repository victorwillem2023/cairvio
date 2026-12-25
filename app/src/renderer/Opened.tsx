import { useEffect, useState } from 'react';
import type { HowOpened as How } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const when = (at: number) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
// the welcome page and the pages of a project both show it, and the program says it once
let asked: Promise<How> | undefined;

/** What went wrong before this window opened: it stopped, or the list was damaged. `ready`: the sessions are known, so the one that was open can come back. */
export function Opened({ ready, onTalk }: { ready: boolean; onTalk?: (id: string) => void }) {
  const [how, setHow] = useState<How>({});
  useEffect(() => { let here = true; (asked ??= cairvio.opened()).then((h) => { if (here) setHow(h); }, () => undefined); return () => { here = false; }; }, []);
  const talk = how.stopped?.talk;
  useEffect(() => { if (talk && ready && onTalk) { const now = { ...how, stopped: { talk: null } }; asked = Promise.resolve(now); setHow(now); onTalk(talk); } }, [talk, ready, onTalk, how]);
  if (!how.stopped && !how.damaged) return null;
  const close = () => { asked = Promise.resolve({}); setHow({}); };
  return (
    <div className="notice over opened" role="alert">
      <span>{how.damaged ? <>
        Your list of projects and sessions {how.damaged.kept ? 'was damaged' : 'was gone'}. {how.damaged.from ? `Cairvio put back its copy of ${when(how.damaged.from)}, so only what changed after that can be missing.` : 'There was no copy yet, so the list starts empty. Open your projects again. If you made a backup, you can put it back in Settings.'} The files in your projects are untouched.{how.damaged.kept && ` The damaged list is kept here: ${how.damaged.kept}`}
      </> : 'Cairvio’s window stopped and opened again by itself. Your projects and sessions are still here.'}</span>
      <button className="tool" aria-label="Close" onClick={close}><Icon name="close" size={14} /></button>
    </div>
  );
}
