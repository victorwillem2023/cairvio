import { useEffect, useState } from 'react';
import type { BigChoice, Chosen, Project, Start } from '../shared/types';
import { choicesChanged, choseOf } from '../shared/choices';
import { UNSURE } from '../shared/starting';
import { Composer } from './Composer';
import { Icon } from './Icon';
import { said } from './Studio';
import './choices.css';

const { cairvio } = window;

/** A way as a few names in a row, from where something starts to where it ends. */
const Row = ({ parts }: { parts: string[] }) => (parts.length > 1 ? <span className="big-row" aria-hidden="true">{parts.map((p, i) => <span key={`${i} ${p}`}>{i > 0 && <Icon name="right" size={12} />}<i>{p}</i></span>)}</span> : null);

/** One choice that is hard to undo, with the ways to go. The advice stands first. */
export function AskBig({ s, b, onAnswer }: { s: Start; b: BigChoice; onAnswer: (a: string) => unknown }) {
  const all = s.weighed!.big;
  return (
    <div className="ask tall">
      <div className="words"><strong>{b.ask}</strong><span className="soft">{all.length > 1 && `Big choice ${all.indexOf(b) + 1} of ${all.length}. `}{b.why}</span></div>
      <div className="big-ways">{b.ways.map((w, i) => (
        <button key={w.label} className={i ? 'big-way' : 'big-way first'} onClick={() => onAnswer(w.label)}>
          <strong>{w.label}{!i && b.because && <span className="tag">Our advice</span>}</strong><Row parts={w.parts} /><span className="soft">{w.means}</span>{!i && b.because && <span className="soft because">{b.because}</span>}
        </button>
      ))}</div>
      <div className="big-say"><Composer keep={`big ${s.id} ${b.about}`} placeholder="Or say it in your own words" onSend={onAnswer} /><button className="button quiet" onClick={() => onAnswer(UNSURE)}>{b.because ? 'Not sure, take the advice' : 'Not sure, take the first'}</button></div>
    </div>
  );
}

/** What was chosen so far in a new project, and what Cairvio decides itself. */
export function BigGiven({ s, onChange }: { s: Start; onChange: (choice: string) => void }) {
  const w = s.weighed!, given = w.big.filter((b) => b.picked !== undefined), changed = choicesChanged(s);
  return (
    <>
      {given.length > 0 && <ul className="given">{given.map((b) => (
        <li key={b.id}><span className="soft">{b.about}</span><strong>{b.picked === UNSURE ? `Not sure yet, so: ${choseOf(b)}` : choseOf(b)}</strong>{!s.path && <button className="link" disabled={!!s.doing} aria-label={`Change: ${b.about}`} onClick={() => onChange(b.id)}>Change</button>}</li>
      ))}</ul>}
      {!w.busy && !w.big.length && <p className="soft big-nothing">{w.failed ? 'Cairvio didn’t look for them. You can still ask for it later, under Architecture.' : 'None. Nothing in this app is hard to change later, so there is nothing to choose now.'}</p>}
      {w.small.length > 0 && <details className="big-small"><summary>{w.small.length === 1 ? 'One small choice' : `${w.small.length} small choices`} Cairvio made itself</summary><ul>{w.small.map((x) => <li key={x.about}><strong>{x.about}</strong><span className="soft">{x.chose}</span></li>)}</ul></details>}
      {changed.length > 0 && <ul className="was">{changed.map((x) => <li key={x.id}>{x.text}</li>)}</ul>}
    </>
  );
}

/** The choices of a project, from its own page. `code`: there is something to read them from. */
export function BigChoices({ project, code, onSession }: { project: Project; code: boolean; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Chosen | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => { let here = true; cairvio.choices.of(project.path).then((c) => { if (here) setAll(c); }, () => undefined); return () => { here = false; }; }, [project.path]);
  const look = (about?: string) => { setBusy(true); setWhy(''); cairvio.choices.look(project.path, about).then(onSession, (e) => setWhy(said(e))).finally(() => setBusy(false)); };
  if (!all || (!all.big.length && !all.small.length && !code)) return null;
  return (
    <section className="big-chosen">
      <h2>Big choices<span>Hard to undo later</span></h2>
      {all.big.length > 0 ? <ul>{all.big.map((c) => (
        <li key={c.about}><details>
          <summary><span className="soft">{c.about}</span><strong>{c.chose}</strong><Icon name="down" size={14} /></summary>
          <dl>
            {([['Why', c.why], ['Instead of', c.instead.join(', or ')], ['Look again when', c.again], ['Changing it later', c.undo], ['Decided by', c.by]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <button className="button" disabled={busy} onClick={() => look(c.about)}>Look at this again</button>
        </details></li>
      ))}</ul> : code ? <div className="big-none"><p className="soft">They aren’t written down yet. An agent can find them in your code and write down what was chosen and why. It changes no code.</p><button className="button" disabled={busy} onClick={() => look()}>Write them down</button></div>
        : <p className="soft">None so far.</p>}
      {all.small.length > 0 && <details className="big-small"><summary>{all.small.length === 1 ? 'One small choice' : `${all.small.length} small choices`} made without asking</summary><ul>{all.small.map((x) => <li key={x.about}><strong>{x.about}</strong><span className="soft">{x.chose}</span></li>)}</ul></details>}
      {why && <p className="notice" role="status">{why}</p>}
    </section>
  );
}
