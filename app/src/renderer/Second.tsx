import { useState } from 'react';
import type { Agent, Item } from '../shared/types';
import { agentSaid } from '../shared/plain';
import { NAMES } from '../shared/agents';
import { Icon } from './Icon';

const { cairvio } = window;

/** What the other agent saw in the change. The person says what goes back; the ones to fix are ticked already. */
export function SecondCard({ session, item, agent, busy, listed }: { /** The small things stand on their own list. */ listed: boolean; session: string; item: Extract<Item, { kind: 'second' }>; agent: Agent; busy: boolean }) {
  const { remarks, state, sent } = item;
  // a small thing holds nothing up, so it stands on the list for later and not here too
  const here = remarks.map((r, i) => ({ r, i })).filter(({ r }) => r.weight === 'fix' || !listed);
  const [why, setWhy] = useState('');
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const on = picked ?? new Set(remarks.flatMap((r, i) => (r.weight === 'fix' ? [i] : [])));
  const flip = (i: number) => { const next = new Set(on); if (!next.delete(i)) next.add(i); setPicked(next); };
  const { short } = NAMES[item.by];
  return (
    <li className={`report ${state !== 'read' ? '' : here.length && !sent ? 'open' : 'approved'}`}>
      <div className="head">
        <span className="name">Checked by {short}</span>
        {state === 'reading' && <><span className="mark soft"><span className="spin" />Looking for mistakes</span><button className="link" onClick={() => void cairvio.stop(session)}>Stop</button></>}
        {state === 'failed' && <span className="mark dim">{item.stopped ? 'Stopped before it finished' : item.timedOut ? 'Took too long to finish' : 'It couldn’t finish this time'}</span>}
        {state === 'read' && (sent ? <span className="green mark"><Icon name="ok" size={14} />Sent to {NAMES[agent].short}</span>
          : here.length ? <span className="amber mark"><Icon name="alert" size={14} />{here.length} {here.length === 1 ? 'remark' : 'remarks'}</span>
          : item.partial ? <span className="amber mark"><Icon name="alert" size={14} />Couldn’t look at all of it</span>
          : <span className="green mark"><Icon name="ok" size={14} />Found nothing {remarks.length ? 'serious' : 'wrong'}</span>)}
      </div>
      {here.length > 0 && (
        <div className="lines remarks">
          {here.map(({ r, i }) => (
            <div className="remark" key={r.what}>
              <input type="checkbox" aria-label={`Fix this: ${r.what}`} checked={sent ? sent.includes(i) : on.has(i)} disabled={Boolean(sent)} onChange={() => flip(i)} />
              <details><summary><span className="name">{r.what}</span>{r.weight === 'advice' && <span className="dim">Can wait</span>}<Icon name="down" size={14} /></summary><p>{agentSaid(r.why)}</p>{r.where && <p className="path">{r.where}</p>}</details>
            </div>
          ))}
        </div>
      )}
      {here.length > 0 && !sent && <div className="under"><button className="button main" disabled={!on.size || busy} onClick={() => { setWhy(''); cairvio.fix(session, [...on]).catch(() => setWhy('That didn’t work. Is your disk full?')); }}>Let {NAMES[agent].short} fix {on.size === 1 ? 'it' : `these ${on.size || ''}`}</button>{why && <span className="soft" role="alert">{why}</span>}</div>}
    </li>
  );
}
