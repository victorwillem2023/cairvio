import type { Again as Fit, Start } from '../shared/types';
import { buildsOn, toChoose } from '../shared/again';
import { Icon } from './Icon';
import './again.css';

const things = (n: number) => (n === 1 ? 'one thing' : `${n} things`);

/** What fits from the other projects. Before the person's word each can be left out; after it only what it builds on stands here. */
export function AgainList({ s, off, onOff, onOpen, onSession }: { s: Start; off: string[]; onOff: (key: string) => void; onOpen?: (() => void) | undefined; onSession: (id: string) => void }) {
  const settled = Boolean(s.again?.settled), all = settled ? buildsOn(s) : s.again?.found ?? [];
  const words = (a: Fit) => <span className="words"><strong>{a.name}<small className="dim">from {a.app}</small></strong><span className="soft">{a.why}</span>{a.licence && <small className="dim">Licence: {a.licence}. Your agent looks at what it asks before it uses anything.</small>}{a.loose && !settled && <small className="dim">It hangs on much of {a.app}, so an agent makes a loose copy first. You look at that once.</small>}{a.into && <small>{a.making === 'stopped' ? 'The loose copy stopped. This project gets the files as they are.' : a.making === 'yours' ? `The loose copy in ${a.app} waits for you.` : `An agent is making a loose copy in ${a.app}. You look at it when it’s done.`} <button className="link" onClick={() => onSession(a.into!)}>Open that work</button></small>}</span>;
  return (
    <div className="frame again">
      {settled && !all.length && <p className="soft">You start without them.</p>}
      {all.length > 0 && <ul>{all.map((a) => <li key={a.key}>{settled ? <><span className="green"><Icon name="ok" size={14} /></span>{words(a)}</> : <label><input type="checkbox" checked={!off.includes(a.key)} onChange={() => onOff(a.key)} />{words(a)}</label>}</li>)}</ul>}
      {settled && onOpen && <button className="link" onClick={onOpen}>Change</button>}
    </div>
  );
}

/** Asked once, after the questions and before the plan. */
export function AskAgain({ s, off, onAnswer }: { s: Start; off: string[]; onAnswer: (keys: string[]) => void }) {
  const all = toChoose(s), keys = all.map((a) => a.key).filter((k) => !off.includes(k));
  return (
    <div className="ask">
      <div className="words"><strong>You already have {things(all.length)} for this</strong><span className="soft">Your other projects stay as they are. This one gets its own copy, and the plan builds on it.</span></div>
      <div className="choices"><button className="button" onClick={() => onAnswer([])}>Start without</button>{keys.length > 0 && <button className="button main" onClick={() => onAnswer(keys)}>{keys.length === 1 ? 'Build on it' : `Build on these ${keys.length}`}</button>}</div>
    </div>
  );
}

/** Only when there are projects nobody looked through: without that, nothing in them can come up. */
export function LookBack({ s, onLook }: { s: Start; onLook: () => void }) {
  const n = s.again?.unseen ?? 0;
  if (s.again?.looking) return <li className="quietly"><span className="mark"><span className="spin" />Looking through your other projects. You can go on meanwhile.</span></li>;
  if (!n) return null;
  return <li className="quietly look-back"><span>Cairvio hasn’t looked through {n === 1 ? 'one of your projects' : `${n} of your projects`} yet for parts that fit here.</span><button className="link" title="It uses a little of your Claude plan" onClick={onLook}>Look now</button></li>;
}
