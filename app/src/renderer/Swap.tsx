import { useEffect, useState } from 'react';
import type { Swap as Swapped, Way } from '../shared/types';
import { pointsOf } from '../shared/planpoints';
import { Icon } from './Icon';

const { cairvio } = window;

/** The points of an approved plan, each with a way to change it, also while it builds. */
export function Swap({ session, plan, swaps, onClose }: { session: string; plan: string; swaps: Swapped[]; onClose: () => void }) {
  const [point, setPoint] = useState<string | null>(null);
  const points = pointsOf(plan);
  if (point) return <Other session={session} point={point} onBack={() => setPoint(null)} onDone={onClose} />;
  return (
    <div className="swap">
      <h3>Which one do you want in another way?</h3>
      <ul>{points.map((p) => { const now = swaps.find((s) => s.point === p); return <li key={p}><button onClick={() => setPoint(p)}><span className="name">{now ? <><s className="dim">{p}</s> {now.to}</> : p}</span><Icon name="change" size={14} /></button></li>; })}</ul>
    </div>
  );
}

function Other({ session, point, onBack, onDone }: { session: string; point: string; onBack: () => void; onDone: () => void }) {
  const [ways, setWays] = useState<Way[] | null>(null);
  const [own, setOwn] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.ways(session, point).then((w) => { if (here) setWays(w); }, () => { if (here) setWays([]); });
    return () => { here = false; };
  }, [session, point]);
  const take = (to: string) => { if (to.trim()) { void cairvio.instead(session, point, to); onDone(); } };
  return (
    <div className="swap">
      <h3><button className="tool" aria-label="Back" onClick={onBack}><Icon name="back" size={14} /></button>{point}</h3>
      {ways === null ? <p className="soft"><span className="spin" /> Thinking of other ways. You can type yours already.</p>
        : ways.length > 0 ? <div className="ways">{ways.map((w) => <button key={w.what} onClick={() => take(w.what)}><strong>{w.what}</strong>{w.good && <span className="green"><Icon name="plus" size={13} />{w.good}</span>}{w.bad && <span className="amber"><Icon name="alert" size={13} />{w.bad}</span>}</button>)}</div>
        : <p className="soft">No other way came up. Say below what you want.</p>}
      <form className="own" onSubmit={(e) => { e.preventDefault(); take(own); }}><input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Or say how you want it" aria-label="How you want it" /><button className="button main" disabled={!own.trim()}>Change it</button></form>
    </div>
  );
}
