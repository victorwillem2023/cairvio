import { useState } from 'react';
import type { Challenge, Decision, Ideas, Way } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const DOUBTS = ['Too complicated', 'Too slow', 'It won’t grow with me', 'It costs too much'];

/** Lines from the question to each way it could go; the one that was taken is drawn through. */
function Fork({ options }: { options: Way[] }) {
  const n = options.length;
  return (
    <svg className="fork" viewBox={`0 0 ${n * 100} 40`} preserveAspectRatio="none" aria-hidden="true">
      {options.map((_, i) => ({ i, x: i * 100 + 50 })).reverse().map(({ i, x }) => <path key={i} className={i ? '' : 'taken'} d={`M${n * 50} 0C${n * 50} 26 ${x} 12 ${x} 40`} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

const Sides = ({ good, bad }: Way) => <>{good && <span className="green"><Icon name="plus" size={14} />{good}</span>}{bad && <span className="amber"><Icon name="alert" size={14} />{bad}</span>}</>;

/** One choice in the app: what it is, what else was possible, and a way to doubt it. Nothing here asks for an answer. */
export function Choice({ project, idea, d, onAll, onSession, onPage }: { project: string; idea: string; d: Decision; onAll: (a: Ideas) => void; onSession: (id: string) => void; onPage: (path: string) => void }) {
  const [open, setOpen] = useState(Boolean(d.challenge && !d.challenge.kept));
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [own, setOwn] = useState('');
  const [why, setWhy] = useState('');
  const run = (what: Promise<unknown>) => { setBusy(true); setWhy(''); return what.catch((e: Error) => setWhy(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''))).finally(() => setBusy(false)); };
  const doubt = (words: string) => { if (words.trim()) void run(cairvio.ideas.challenge(project, idea, d.about, words).then((a) => { setOwn(''); setAgain(false); onAll(a); })); };
  const change = (to: string) => { if (to.trim()) void run(cairvio.ideas.change(project, idea, d.about, to).then(onSession)); };
  const keep = () => run(cairvio.ideas.keep(project, idea, d.about).then((a) => { setOpen(false); onAll(a); }));
  const weighed = again ? undefined : d.challenge;
  return (
    <section className="choice">
      <h3>{d.about}</h3>
      <Fork options={d.options} />
      <ul className="options">{d.options.map((o) => <li key={o.what} className={o.chosen ? 'taken' : ''}>{o.chosen && <span className="tag"><Icon name="ok" size={12} />Chosen</span>}<strong>{o.what}</strong><Sides {...o} /></li>)}</ul>
      <div className="foot-row">
        {d.page ? <button className="button quiet from" title="Open the page" onClick={() => onPage(d.page!)}><Icon name="docs" size={14} />Written in your docs</button> : <span className="dim from"><Icon name="search" size={14} />Read from the code</span>}
        {d.challenge?.kept && !open && <span className="green from"><Icon name="ok" size={14} />Challenged, and kept</span>}
        <button className="button" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="fork" size={14} />{open ? 'Leave it' : 'Challenge this'}</button>
      </div>
      {open && (weighed ? <Weighed c={weighed} busy={busy} onKeep={keep} onChange={change} onAgain={() => setAgain(true)} /> : (
        <div className="doubt">
          <h4>What bothers you?</h4>
          {busy ? <p className="soft thinking"><span className="spin" />A fresh agent weighs it against your code. That takes a minute, and you can go on with something else.</p> : <>
            <div className="chips">{[d.options[0]!.bad, ...DOUBTS].filter(Boolean).map((w) => <button key={w} onClick={() => doubt(w)}>{w}</button>)}</div>
            <form className="mine" onSubmit={(e) => { e.preventDefault(); doubt(own); }}><input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Or say it in your own words" aria-label="What bothers you" /><button className="button" disabled={!own.trim()}>Weigh it</button></form>
          </>}
        </div>
      ))}
      {why && <p className="notice">{why}</p>}
    </section>
  );
}

/** The answer to a doubt: both sides, what the agent would do, and the other ways. The person decides. */
function Weighed({ c, busy, onKeep, onChange, onAgain }: { c: Challenge; busy: boolean; onKeep: () => void; onChange: (to: string) => void; onAgain: () => void }) {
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
