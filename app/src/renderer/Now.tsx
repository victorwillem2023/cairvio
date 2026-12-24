import { useEffect, useState } from 'react';
import type { Doing } from '../shared/types';
import { lasted, QUIET } from '../shared/lasted';

/** What the agent does now and since when, so nobody has to guess whether it still works. `looks`: it is looking at the app. */
export function Now({ doing, looks, onStop }: { doing?: Doing | undefined; looks: boolean; onStop?: (() => void) | undefined }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ran = doing ? now - doing.since : 0, still = doing ? now - doing.moved : 0;
  return (
    <li className="now">
      <div className="soft thinking"><span className="spin" /><span className="name">{looks ? 'Looking at how it turned out' : doing?.what || (doing?.helpers ? 'Working behind the talk' : 'Thinking')}</span>{ran >= 10_000 && <span className="for">{lasted(ran)}</span>}</div>
      {doing?.helpers?.map((h, i) => <p key={i} className="soft">{h.name}<span className="dim">{[h.steps > 0 && `${h.steps} ${h.steps === 1 ? 'step' : 'steps'}`, h.what && h.what[0]!.toLowerCase() + h.what.slice(1)].filter(Boolean).join(', ')}</span></p>)}
      {still >= QUIET && <p className="soft" role="status">Nothing new came in for {lasted(still)}.{onStop && <> If you don’t trust it, <button className="link" onClick={onStop}>stop it</button>. What it made stays.</>}</p>}
    </li>
  );
}
