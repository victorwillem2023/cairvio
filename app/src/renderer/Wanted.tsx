import { useState } from 'react';
import type { Wanted } from '../shared/types';
import { Icon } from './Icon';
import './wanted.css';

const { cairvio } = window;
const why = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
const WHAT: Record<Wanted['make'], [what: string, go: string, where: string]> = {
  kind: ['A new kind for your Studio', 'Add it', 'is in your Studio'],
  plugin: ['A plugin for your agents', 'Make it', 'is being made. You switch it on yourself, under Settings, Plugins.'],
  part: ['A part for all your apps', 'Make it', 'is being made. You look at it first, under Collection, All my apps.'],
};
const HAVE: [string, number, number][] = [['Screen', 1280, 800], ['Post', 1080, 1080], ['Story', 1080, 1920], ['Banner', 1500, 500]];

/** Each kind as an empty sheet, in its own proportions; the new one stands beside them and shows what is in it. */
function Sheets({ w }: { w: Wanted }) {
  const fit = (width: number, height: number, most: number) => { const by = most / Math.max(width, height); return { width: width * by, height: height * by }; };
  return (
    <div className="sheets" aria-hidden="true">
      {HAVE.map(([name, x, y]) => <figure key={name}><i style={fit(x, y, 46)} /><figcaption>{name}</figcaption></figure>)}
      <figure className="new"><i style={fit(w.width!, w.height!, 104)}>{w.holds.map((h) => <b key={h} />)}</i><figcaption>{w.name}</figcaption></figure>
    </div>
  );
}
/** Where a plugin or a part stands: between the agent and what it can do then, or between this app and the next ones. */
const Row = ({ w }: { w: Wanted }) => (
  <div className="between" aria-hidden="true">
    <span className="box"><Icon name={w.make === 'plugin' ? 'helper' : 'app'} />{w.make === 'plugin' ? 'Your agents' : 'This app'}</span><i />
    <span className="box new"><Icon name={w.make === 'plugin' ? 'plus' : 'collection'} />{w.name}</span><i />
    <span className="box">{w.make === 'plugin' ? w.holds[0] : 'Your other apps'}</span>
  </div>
);

/** One thing that is missing here, as the agent sees it. Folded until the person opens it. */
export function WantedCard({ session, now, onStudio, onSession }: { session: string; now: Wanted; onStudio: (kind: string) => void; onSession: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [no, setNo] = useState('');
  const [what, go, where] = WHAT[now.make];
  const choose = (choice: 'yes' | 'no') => { setNo(''); cairvio.wanted.choose(session, now.id, choice).catch((e) => setNo(why(e))); };
  if (now.choice === 'yes') return (
    <li className="report wanted"><div className="stored">
      <span className="green"><Icon name="ok" size={14} />{now.name}<span className="soft">{where}</span></span>
      {now.make === 'kind' ? <button className="button small" onClick={() => onStudio(now.id)}>Make one</button> : now.into && <button className="button small" onClick={() => onSession(now.into!)}>Follow it</button>}
    </div></li>
  );
  return (
    <li className="report wanted">
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="light" /></span><span className="name">An idea for Cairvio</span><span className="soft cut">{now.name}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && <div className="idea">
        {now.make === 'kind' ? <Sheets w={now} /> : <Row w={now} />}
        <div><small className="dim">{what}</small><strong>{now.gives}</strong><p className="soft">{now.why}</p><p className="slots">{now.holds.map((h) => <span key={h} className="slot">{h}</span>)}</p></div>
        {no && <p className="red" role="alert">{no}</p>}
        <span className="keep-or"><button className="button small" title="No other ideas in this project for a week" onClick={() => choose('no')}>Not needed</button><button className="button small main" onClick={() => choose('yes')}>{go}</button></span>
      </div>}
    </li>
  );
}
