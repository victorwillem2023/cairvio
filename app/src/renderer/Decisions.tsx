import { useEffect, useState } from 'react';
import type { Project, Settled } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';
import './choices.css';
import './decisions.css';

const { cairvio } = window;
/** So many are in sight. The rest is one press away. */
const FIRST = 6;
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const STATE = { made: 'That work is saved', busy: 'That work isn’t saved yet', left: 'That talk was closed before its work was saved, so other talks don’t hear this' };

/** What the person decided in the talks about this project. Read from those talks each time, so there is nothing here to keep up. */
export function Decisions({ project, onSession }: { project: Project; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Settled[]>([]);
  const [whole, setWhole] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => { let here = true; setAll([]); cairvio.choices.decided(project.path).then((d) => { if (here) setAll(d); }, () => undefined); return () => { here = false; }; }, [project.path]);
  const again = (d: Settled) => { setBusy(true); setWhy(''); cairvio.choices.again(project.path, d.session, d.about).then(onSession, (e) => setWhy(said(e))).finally(() => setBusy(false)); };
  if (!all.length) return null;
  return (
    <section className="big-chosen your-decisions">
      <h2>What you decided<span>Every new talk hears this</span></h2>
      <ul>{(whole ? all : all.slice(0, FIRST)).map((d) => (
        <li key={`${d.session} ${d.about}`} className={d.state === 'left' ? 'left' : undefined}><details>
          <summary><span className="soft">{d.about}</span><strong>{d.chose}</strong>{d.moved && <span className="tag">Files changed since</span>}<Icon name="down" size={14} /></summary>
          <dl>
            <div><dt>Decided on</dt><dd>{day(d.at)}</dd></div>
            <div><dt>In the talk</dt><dd><button className="link" onClick={() => onSession(d.session)}>{d.talk}</button></dd></div>
            {d.was && <div><dt>Before that</dt><dd>{d.was}</dd></div>}
            <div><dt>Now</dt><dd>{STATE[d.state]}.{d.moved && ' The files it changed were changed again since, so this can be different by now.'}</dd></div>
          </dl>
          <button className="button" disabled={busy} onClick={() => again(d)}>Decide this again</button>
        </details></li>
      ))}</ul>
      {all.length > FIRST && !whole && <button className="link" onClick={() => setWhole(true)}>Show all {all.length}</button>}
      {why && <p className="notice" role="status">{why}</p>}
    </section>
  );
}
