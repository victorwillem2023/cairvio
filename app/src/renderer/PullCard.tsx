import { useState } from 'react';
import { pullLines } from '../shared/pull';
import { atPlace } from '../shared/pull-place';
import type { Pull } from '../shared/pull-types';
import { Icon } from './Icon';
import './pullcard.css';

const { cairvio } = window;
const PICTURE = { good: 'ok', look: 'alert', open: 'clock' } as const;
const COLOUR = { good: 'green', look: 'amber', open: 'soft', busy: 'soft' } as const;

/** The pull request of this work, as GitHub said it last. `here`: it is on main on this computer too. */
export function PullCard({ session, pull, here }: { session: string; pull: Pull; here: boolean }) {
  const [asking, setAsking] = useState(false);
  const again = () => { setAsking(true); void cairvio.lookPull(session).finally(() => setAsking(false)); };
  const there = (text: string) => atPlace(pull.url, text);
  const { remarks = [] } = pull, done = here || pull.state === 'merged', over = done || pull.state === 'closed';
  return (
    <li className="report pullcard">
      <header><Icon name="pull" /><strong>{pull.title ?? there('Pull request')}</strong><a href={pull.url} target="_blank" rel="noreferrer">{there(pull.number ? `#${pull.number} on GitHub` : 'On GitHub')}</a></header>
      <ul>
        {(here ? [{ tone: 'good' as const, say: there('It is on main, on GitHub and on this computer') }] : pullLines(pull)).map((l) => <li key={l.say} className={COLOUR[l.tone]}>{l.tone === 'busy' ? <span className="spin" /> : <Icon name={PICTURE[l.tone]} size={16} />}{l.say}</li>)}
      </ul>
      {!over && remarks.length > 0 && <details open={remarks.length < 4}><summary>What they wrote<Icon name="down" size={14} /></summary>{remarks.map((r, i) => <blockquote key={i}><p>{r.text}</p><small className="soft">{r.by}{r.where && <> about <span className="path">{r.where}</span></>}</small></blockquote>)}</details>}
      {!done && <footer className="soft">{pull.lost ? `${pull.lost}${pull.state === 'new' ? '' : ' This is what it said before.'}` : pull.read ? `${there('GitHub')} said this at ${new Date(pull.read).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}<button className="link" disabled={asking} onClick={again}>{asking ? 'Asking' : 'Ask again'}</button></footer>}
    </li>
  );
}
