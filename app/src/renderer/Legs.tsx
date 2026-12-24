import { useState } from 'react';
import type { Leg, Linked, SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import { Mark } from './Sidebar';

const { cairvio } = window;
const DOING = { plan: 'Plan approved', build: 'Building', check: 'Checked', commit: 'Committed', push: 'On GitHub' } as const;

/** The repos this work goes through, in order: each engine first, then the app itself. */
export function Legs({ id, legs, app, sessions, onSession }: { id: string; legs: Leg[]; app: string; sessions: SessionInfo[]; onSession: (id: string) => void }) {
  const waits = legs.some((l) => l.state !== 'taken');
  return (
    <ol className="legs" aria-label="The repos this work goes through">
      {legs.map((l) => {
        const s = sessions.find((x) => x.id === l.session);
        const at = s?.stages.at(-1);
        return (
          <li key={l.session}>
            <button className={`leg ${l.state === 'busy' ? 'now' : 'done'}`} onClick={() => onSession(l.session)}>
              {l.state !== 'busy' ? <span className="green"><Icon name="ok" size={14} /></span> : s && <Mark state={s.state} />}
              <span><strong>{l.name}</strong><small className={l.state === 'busy' && s?.state === 'needs-you' ? 'amber' : ''}>{l.state !== 'busy' ? (l.version ? `${l.version} is out` : l.byHand ? 'Not waited for' : 'Done') : s?.state === 'needs-you' ? 'Needs you' : at ? DOING[at] : s?.changes?.length ? 'Building' : 'Working on it'}</small></span>
            </button>
            {l.state === 'busy' && s?.stages.includes('commit') && s.state !== 'working' && <button className="button quiet" title={`It waits until this change is ${l.before ? 'in a new version' : 'on main'} on GitHub`} onClick={() => void cairvio.legGo(id, l.session)}>Go on now</button>}
            <Icon name="right" size={14} />
          </li>
        );
      })}
      <li><span className={`leg ${waits ? '' : 'now'}`}><span><strong>{app}</strong><small>{!waits ? 'Goes on with it' : legs.every((l) => l.state !== 'busy') ? 'Ready to go on' : legs.some((l) => l.state === 'busy' && l.before) ? 'Waits for the new version' : 'Waits for it'}</small></span></span></li>
    </ol>
  );
}

/** Asks what has to change in an engine before this work can go on. */
export function AddLeg({ session, engines, onClose }: { session: string; engines: Linked[]; onClose: () => void }) {
  const [repo, setRepo] = useState(engines[0]!.repo);
  const [words, setWords] = useState('');
  const [why, setWhy] = useState('');
  const one = engines.find((e) => e.repo === repo)!;
  const go = async () => {
    try { await cairvio.leg(session, repo, words); onClose(); } catch (e) { setWhy((e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')); }
  };
  return (
    <form className="addleg" onSubmit={(e) => { e.preventDefault(); if (words.trim()) void go(); }}>
      {engines.length > 1 && <span className="switch" role="group" aria-label="Which one">{engines.map((e) => <button type="button" key={e.repo} aria-pressed={e.repo === repo} onClick={() => setRepo(e.repo)}>{e.name}</button>)}</span>}
      <textarea autoFocus rows={2} value={words} onChange={(e) => setWords(e.target.value)} placeholder={`What should ${one.name} do first?`} aria-label={`What should ${one.name} do first?`} />
      <p className="soft">It gets its own folder, checks and your yes. This work {one.at ? 'takes the new version by itself once it is out' : 'goes on by itself once it is on GitHub'}.</p>
      {why && <p className="red">{why}</p>}
      <div className="choices"><button type="button" className="button" onClick={onClose}>Not now</button><button className="button main" disabled={!words.trim()}>Start in {one.name}</button></div>
    </form>
  );
}
