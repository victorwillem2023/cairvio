import { useEffect, useState } from 'react';
import type { Also as One } from '../shared/types';
import { Icon, type IconName } from './Icon';

const { cairvio } = window;
const day = (on: string) => new Date(`${on}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const LOOKS: Record<One['kind'], [icon: IconName, colour: string]> = { words: ['talk', 'blue'], version: ['up', 'green'], decision: ['point', 'amber'], page: ['docs', 'soft'] };
const said = (a: One): [title: string, more: string] => {
  switch (a.kind) {
    case 'words': return [a.words.length === 1 ? 'A plain name' : `${a.words.length} plain names`, a.words.map((w) => w.name).join(', ')];
    case 'version': return [`${a.name} goes up`, `${a.before ?? 'New'} to ${a.after}`];
    case 'decision': return ['A decision', a.title];
    case 'page': return [a.fresh ? 'A new page' : 'A page kept right', a.title];
  }
};

/** What the change also moved: each a small tile that opens. */
export function Also({ session, tree }: { session: string; tree: string }) {
  const [all, setAll] = useState<One[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let here = true;
    cairvio.also(session, tree).then((l) => { if (here) setAll(l); }, () => undefined);
    return () => { here = false; };
  }, [session, tree]);
  if (!all.length) return null;
  const a = open === null ? undefined : all[open];
  return (
    <div className="also">
      <h3>This also moved around the code</h3>
      <div className="tiles-of">{all.map((x, i) => {
        const [icon, colour] = LOOKS[x.kind];
        const [title, more] = said(x);
        return <button key={i} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><span className={colour}><Icon name={icon} size={15} /></span><span className="name"><strong>{title}</strong><small>{more}</small></span></button>;
      })}</div>
      {a && <div className="opened" key={open}>{detail(a)}</div>}
    </div>
  );
}

const Sides = ({ before, after }: { before?: string | undefined; after?: string | undefined }) => <div className="two">{before && <p><small>Before</small>{before}</p>}{after && <p className="now"><small>{before ? 'Now' : 'What it says'}</small>{after}</p>}</div>;

function detail(a: One) {
  switch (a.kind) {
    case 'words': return <><ul className="renamed">{a.words.map((w) => <li key={w.path}><code title={w.path}>{w.was ?? w.path.split('/').at(-1)}</code><Icon name="right" size={14} /><strong>{w.name}</strong></li>)}</ul><p className="soft">Every screen here uses these names, so you never have to read a file name.</p></>;
    case 'version': return <ol className="versions-of">{[...a.past.filter((p) => p.version !== a.before), ...(a.before ? [{ version: a.before, on: a.past.find((p) => p.version === a.before)?.on ?? '' }] : [])].map((p) => <li key={p.version}><i />{p.version}<small>{p.on ? day(p.on) : 'Now'}</small></li>)}<li className="next"><i />{a.after}<small>This work</small></li></ol>;
    case 'decision': return <><strong>{a.title}</strong><p>{a.text}</p></>;
    case 'page': return <><strong>{a.title}</strong>{a.before || a.after ? <Sides before={a.before} after={a.after} /> : <p className="soft">Only small things in it changed.</p>}</>;
  }
}
