import { useState } from 'react';
import type { Challenge, Way } from '../shared/types';
import { Icon } from './Icon';

const DOUBTS = ['Too complicated', 'Too slow', 'It won’t grow with me', 'It costs too much'];

export const Sides = ({ good, bad }: Way) => <>{good && <span className="green"><Icon name="plus" size={14} />{good}</span>}{bad && <span className="amber"><Icon name="alert" size={14} />{bad}</span>}</>;

/** What the person can doubt about a choice, in one press or in their own words. `first`: what it is known to cost. */
export function Bothers({ first = '', own, onOwn: setOwn, busy, onDoubt }: { first?: string; /** What was typed, kept by who shows this, so it is still there after folding it away. */ own: string; onOwn: (words: string) => void; busy: boolean; onDoubt: (words: string) => void }) {
  return (
    <div className="doubt">
      <h4>What bothers you?</h4>
      {busy ? <p className="soft thinking"><span className="spin" />A fresh agent weighs it against your code. That takes a minute, and you can go on with something else.</p> : <>
        <div className="chips">{[first, ...DOUBTS].filter(Boolean).map((w) => <button key={w} onClick={() => onDoubt(w)}>{w}</button>)}</div>
        <form className="mine" onSubmit={(e) => { e.preventDefault(); onDoubt(own); }}><input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Or say it in your own words" aria-label="What bothers you" /><button className="button" disabled={!own.trim()}>Weigh it</button></form>
      </>}
    </div>
  );
}

/** The answer to a doubt: both sides, what the agent would do, and the other ways. The person decides. */
export function Weighed({ c, busy, onKeep, onChange, onAgain }: { c: Challenge; busy: boolean; onKeep: () => void; onChange: (to: string) => void; onAgain: () => void }) {
  const [own, setOwn] = useState('');
  const lean = Math.max(-7, Math.min(7, (c.change.length - c.keep.length) * 3.5));
  return (
    <div className="doubt weighed">
      <p className="said"><Icon name="talk" size={14} />{c.doubt}<button className="more" disabled={busy} onClick={onAgain}>Ask something else</button></p>
      <div className="balance">
        <div><h4 className="green">Why it’s right</h4><ul>{c.keep.map((k) => <li key={k}>{k}</li>)}</ul></div>
        <svg viewBox="0 0 120 84" width="120" height="84" aria-hidden="true"><path d="M60 14v58M42 74h36" /><g style={{ rotate: `${lean}deg` }}><path d="M14 20h92" /><path className="keep" d="M14 20l-10 26h20zM4 46a10 7 0 0 0 20 0" /><path className="turn" d="M106 20l-10 26h20zM96 46a10 7 0 0 0 20 0" /></g></svg>
        <div><h4 className="amber">Why you’re right</h4>{c.change.length ? <ul>{c.change.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="soft">Nothing in the code backs this doubt.</p>}</div>
      </div>
      <p className="advice"><Icon name="light" size={16} />{c.advice}</p>
      <ul className="options">
        {c.ways.map((w) => <li key={w.what}><strong>{w.what}</strong><Sides {...w} /><button className="button" disabled={busy} onClick={() => onChange(w.what)}>Change it to this</button></li>)}
      </ul>
      <div className="mine"><button className="button" disabled={busy} onClick={onKeep}><Icon name="ok" size={14} />Keep it as it is</button>
        <form onSubmit={(e) => { e.preventDefault(); onChange(own); }}><input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Or say how you want it" aria-label="How you want it" />{own.trim() && <button className="button" disabled={busy}>Change it</button>}</form>
      </div>
    </div>
  );
}
