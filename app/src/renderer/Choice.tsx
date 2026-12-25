import { useState } from 'react';
import type { Decision, Ideas, Way } from '../shared/types';
import { Bothers, Sides, Weighed } from './Doubt';
import { Icon } from './Icon';

const { cairvio } = window;

/** Lines from the question to each way it could go; the one that was taken is drawn through. */
function Fork({ options }: { options: Way[] }) {
  const n = options.length;
  return (
    <svg className="fork" viewBox={`0 0 ${n * 100} 40`} preserveAspectRatio="none" aria-hidden="true">
      {options.map((_, i) => ({ i, x: i * 100 + 50 })).reverse().map(({ i, x }) => <path key={i} className={i ? '' : 'taken'} d={`M${n * 50} 0C${n * 50} 26 ${x} 12 ${x} 40`} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

/** One choice in the app: what it is, what else was possible, and a way to doubt it. Nothing here asks for an answer. */
export function Choice({ project, idea, d, onAll, onSession, onPage }: { project: string; idea: string; d: Decision; onAll: (a: Ideas) => void; onSession: (id: string) => void; onPage: (path: string) => void }) {
  const [open, setOpen] = useState(Boolean(d.challenge && !d.challenge.kept));
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [own, setOwn] = useState('');
  const [why, setWhy] = useState('');
  const run = (what: Promise<unknown>) => { setBusy(true); setWhy(''); return what.catch((e: Error) => setWhy(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''))).finally(() => setBusy(false)); };
  const doubt = (words: string) => { if (words.trim()) void run(cairvio.ideas.challenge(project, idea, d.about, words).then((a) => { setAgain(false); onAll(a); })); };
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
        <Bothers first={d.options[0]!.bad} own={own} onOwn={setOwn} busy={busy} onDoubt={doubt} />
      ))}
      {why && <p className="notice">{why}</p>}
    </section>
  );
}
