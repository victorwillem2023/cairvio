import { useState } from 'react';
import { isHeavy } from '../shared/decided';
import type { Decided } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import './decided.css';

/** One choice, with the other ways as buttons and a line for the person's own words. */
function Row({ session, d, open }: { session: string; d: Decided; open: boolean }) {
  const [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const change = async (to: string) => { if (!to.trim()) return; setBusy(true); setWhy(''); try { await window.cairvio.decided.change(session, d.id, to); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };
  return (
    <li>
      <p><strong>{d.about}</strong><span>{d.to ? <><s className="dim">{d.chose}</s> {d.to}<small className="soft"> Your choice</small></> : d.chose}</span>{d.why && !d.to && <span className="soft">{d.why}</span>}</p>
      {open && !d.to && <div className="others-of" role="group" aria-label={`Another way for ${d.about}`}>
        {d.instead.map((i) => <button key={i} className="button small" disabled={busy} title="The agent changes only this" onClick={() => void change(i)}>{i}</button>)}
        <input maxLength={200} disabled={busy} placeholder="Or in your own words" aria-label={`${d.about}, in your own words`} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void change(e.currentTarget.value); }} />
      </div>}
      {why && <p className="red" role="alert">{why}</p>}
    </li>
  );
}

/**
 * The choices the agent made by itself. The small ones stand folded, because nothing waits for them, and are away while it works. What isn't
 * small is always in sight. `done`: the work is committed. `folded`: another question goes first, so what isn't small is one line until then.
 */
export function DecidedCard({ session, all, done, busy, folded = false }: { session: string; all: Decided[]; done: boolean; busy: boolean; folded?: boolean }) {
  const heavy = all.filter(isHeavy), small = all.filter((d) => !isHeavy(d));
  return (
    <>
      {heavy.length > 0 && <Heavy key={String(folded)} session={session} all={heavy} open={!done && !busy} folded={folded} />}
      {small.length > 0 && !busy && <Small session={session} all={small} done={done} />}
    </>
  );
}

function Heavy({ session, all, open, folded }: { session: string; all: Decided[]; open: boolean; folded: boolean }) {
  const [shown, setShown] = useState(!folded);
  const name = <><span className="amber"><Icon name="alert" /></span><span className="name">It chose this without asking you</span></>;
  return (
    <li className="report decided bad">
      <div className="head">{folded ? <button className="fold" aria-expanded={shown} onClick={() => setShown(!shown)}>{name}<span className="soft cut">{shown ? '' : all.map((d) => `${d.about}: ${d.to ?? d.chose}`).join(' · ')}</span><span className={shown ? 'flip' : ''}><Icon name="down" size={14} /></span></button> : name}</div>
      {shown && <ul>{all.map((d) => <Row key={d.id} session={session} d={d} open={open} />)}</ul>}
    </li>
  );
}

function Small({ session, all, done }: { session: string; all: Decided[]; done: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="report decided">
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="light" /></span><span className="name">{all.length === 1 ? '1 small choice' : `${all.length} small choices`} made for you</span><span className="soft cut">{open ? (done ? '' : 'Press another way to change it') : all.map((d) => d.to ?? d.chose).join(' · ')}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && <ul>{all.map((d) => <Row key={d.id} session={session} d={d} open={!done} />)}</ul>}
    </li>
  );
}
