import { useState } from 'react';
import type { Remark } from '../shared/types';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';

const { cairvio } = window;
const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** The small things the reviews found. They hold nothing up, so they wait folded until the person wants them. */
export function LaterList({ session, list, busy, kept, onSession }: { session: string; list: Remark[]; busy: boolean; /** The work is committed: repairing starts a new session. */ kept: boolean; onSession: (id: string) => void }) {
  // by what they say, because the list can change while the person reads it
  const [picked, setPicked] = useState<string[]>([]);
  const [why, setWhy] = useState('');
  const on = list.flatMap((r, i) => (picked.includes(r.what) ? [i] : []));
  const flip = (what: string) => setPicked((now) => (now.includes(what) ? now.filter((x) => x !== what) : [...now, what]));
  const repair = () => { setWhy(''); cairvio.fixLater(session, on).then((to) => { setPicked([]); if (to) onSession(to); }, () => setWhy('That didn’t work. Try it again.')); };
  return (
    <div className="gate later">
      <details><summary><span className="dim"><Icon name="clock" size={15} /></span>{plural(list.length, 'small thing', 'small things')} for later<Icon name="down" size={14} /></summary>
        <div className="report"><div className="lines remarks">{list.map((r) => (
          <div className="remark" key={r.what}>
            <input type="checkbox" aria-label={`Choose this: ${r.what}`} checked={picked.includes(r.what)} onChange={() => flip(r.what)} />
            <details><summary><span className="name">{r.what}</span><Icon name="down" size={14} /></summary><p>{agentSaid(r.why)}</p>{r.where && <p className="path">{r.where}</p>}</details>
          </div>
        ))}</div>
        <div className="under"><button className="button" disabled={!on.length || busy} onClick={repair}>{kept ? 'Repair in a new session' : 'Repair now'}</button><button className="button quiet" disabled={!on.length} onClick={() => void cairvio.dropLater(session, on).then(() => setPicked([]))}>Take off the list</button>{why && <span className="soft" role="alert">{why}</span>}</div></div>
      </details>
    </div>
  );
}
