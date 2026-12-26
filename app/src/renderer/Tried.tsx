import { useEffect, useState } from 'react';
import type { UsedNow } from '../shared/types';
import { Icon } from './Icon';
import './tried.css';
import { heldSays } from '../shared/using';

const { cairvio } = window;

/** What the agent did in the app, with a picture for each step. The person can have it done again in their own app, where they see it happen. */
export function Tried({ session, which }: { session: string; which: string }) {
  const [used, setUsed] = useState<UsedNow | null | undefined>(undefined);
  const [at, setAt] = useState<number | null>(null);
  const [showing, setShowing] = useState(false), [why, setWhy] = useState('');
  const [big, setBig] = useState(false);
  useEffect(() => {
    let here = true;
    void cairvio.used(session, which).catch(() => null).then((u) => { if (here) setUsed(u); });
    return () => { here = false; };
  }, [session, which]);
  useEffect(() => {
    if (!big) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); };
    window.addEventListener('keydown', close);
    void cairvio.app.cover(true);
    return () => { window.removeEventListener('keydown', close); void cairvio.app.cover(false); };
  }, [big]);
  if (used === undefined) return <div className="app-try"><i className="room" /></div>;
  if (used === null) return <p className="app-try soft">The pictures of this aren’t kept anymore.</p>;
  const src = at === null ? used.now : used.pictures[at], look = used.kind === 'look';
  const show = async () => {
    if (showing) { void cairvio.usedShow(session, which); return; }
    setShowing(true); setWhy('');
    setWhy(await cairvio.usedShow(session, which).catch(() => 'That didn’t work. Try it again.') ?? '');
    setShowing(false);
  };
  return (
    <div className="app-try">
      {src && <button className="shot" onClick={() => setBig(true)} aria-label="Show the picture large"><img src={src} alt={at === null ? (look ? 'What was on your screen' : 'How it was at the end') : `After: ${used.steps[at]!.say}`} /></button>}
      <div className="tried-text">
        <p className="soft">{look ? 'What was on your screen then' : used.near === 'same' ? 'In a copy that began as your screen was. Yours didn’t change.' : used.near === 'differs' ? 'In a copy that began almost as your screen was, but not exactly. Yours didn’t change.' : 'In a copy that began at the start of the page. Yours didn’t change.'}</p>
        {used.steps.length > 0 && <ol>{used.steps.map((s, i) => (
          <li key={i}><button className="link" disabled={!used.pictures[i]} aria-pressed={at === i || (at === null && i === used.steps.length - 1)} onClick={() => setAt(i)}>{s.say}</button>{s.failed && <span className="amber"> didn’t work</span>}{s.sends && <span className="soft">: {heldSays(s)}</span>}</li>
        ))}</ol>}
        {used.errors > 0 && <p className="amber mark"><Icon name="alert" size={14} />{used.errors === 1 ? 'The page gave an error' : `The page gave ${used.errors} errors`}</p>}
        {used.can && <p><button className="button small" title="Does these steps for real in your own app, with a pointer you can follow. What throws away, pays or sends is left to you." onClick={() => void show()}><Icon name={showing ? 'stop' : 'run'} size={14} />{showing ? 'Stop' : 'Show me in my app'}</button></p>}
        {why && <p className="amber">{why}</p>}
      </div>
      {big && <button className="big" onClick={() => setBig(false)} aria-label="Close the picture" autoFocus><img src={src} alt="" /></button>}
    </div>
  );
}
