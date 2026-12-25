import { useState } from 'react';
import { START, type Look, type Proposal } from '../shared/cast';
import { Drawing, type CastProps } from './CastDrawing';

const { cairvio } = window;
/** Three ways somebody could look. One of them becomes the sheet, or only its colours do. */
export function CastThree({ m, project, busy, change, ask, to, three, onThree }: CastProps & { three: Proposal[] | undefined; onThree: (t: Proposal[] | null) => void }) {
  const [wish, setWish] = useState('');
  const use = (look: Look) => { change((x) => ({ ...x, look })); to('sheet'); };
  /** The parts of a drawing have names of their own, so only the colours of one person fit on another. */
  const fits = (l: Look) => m.look && !m.look.drawn && !l.drawn;
  const go = () => void ask('three', () => cairvio.cast.three(project, m.key, wish), onThree);
  return (
    <div className="scroll"><div className="c-three">
      <form onSubmit={(e) => { e.preventDefault(); if (!busy && (m.who.trim() || wish.trim())) go(); }}>
        <label>Who it is<textarea rows={2} maxLength={3000} placeholder="A girl of ten who rows out alone, brave and a bit stubborn" value={m.who} onChange={(e) => change((x) => ({ ...x, who: e.target.value }), `${m.key} who`)} /></label>
        <label>What you already see, if you want<input maxLength={1000} placeholder="Something yellow, and a big hat" value={wish} onChange={(e) => setWish(e.target.value)} /></label>
        <div className="btnrow"><button className={`button ${three ? '' : 'main'}`} disabled={busy !== '' || !(m.who.trim() || wish.trim())}>{busy === 'three' && <span className="spin" />}{busy === 'three' ? 'Thinking of three looks' : three ? 'Give me three others' : 'Give me three directions'}</button>{!m.look && <button type="button" className="button" onClick={() => use(START)}>Put someone together myself</button>}</div>
      </form>
      {three && <ul className="c-picks">{three.map((p, i) => <li key={i}>
        <div className="c-stage"><Drawing look={p.look} /><span><Drawing look={p.look} view="side" /><Drawing look={p.look} view="back" /></span></div>
        <h3>{p.title}</h3><p className="soft">{p.why}</p><span className="soft">{p.look.height} cm</span>
        <div className="btnrow"><button className="button main" onClick={() => use({ ...p.look, always: m.look?.always ?? [] })}>Use this one</button>{fits(p.look) && <button className="button" onClick={() => use({ ...m.look!, colours: { ...p.look.colours } })}>Only its colours</button>}</div>
      </li>)}</ul>}
      {three && <p className="soft">These are drawings to choose from. Nothing in your game changes yet.{m.look ? ' Your sheet stays until you choose one, and Undo brings it back.' : ''}</p>}
    </div></div>
  );
}
