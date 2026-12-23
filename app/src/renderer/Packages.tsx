import { useEffect, useState } from 'react';
import type { Update } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';
import './packages.css';

const { cairvio } = window;
const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const HOLE = { critical: 'Closes a critical security hole', high: 'Closes a serious security hole', moderate: 'Closes a security hole', low: 'Closes a small security hole' };

/** One quiet line: newer versions of the packages this app uses. Folded until you open it, and a press starts the work. `row`: at the end of a timeline. */
export function PackageNews({ project, onOpen, row }: { project: string; onOpen: (id: string) => void; row?: true }) {
  const [all, setAll] = useState<Update[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    setAll([]); setOpen(false); setWhy('');
    // without the web there is simply nothing to say
    void cairvio.packages.list(project).then((l) => { if (here) setAll(l); }, () => undefined);
    return () => { here = false; };
  }, [project]);
  if (!all.length) return null;
  const own = all.filter((u) => u.kind === 'own'), small = all.filter((u) => u.kind === 'small' || u.kind === 'inside'), big = all.filter((u) => u.kind === 'big');
  const holes = all.filter((u) => u.closes).length;
  const act = async (run: () => Promise<void>) => { setBusy(true); setWhy(''); try { await run(); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };
  const take = (list: Update[]) => act(async () => onOpen(await cairvio.packages.start(project, list.map((u) => u.name), list[0]!.kind)));
  const button = (list: Update[], main = false) => <button className={main ? 'button main' : 'button'} disabled={busy} onClick={() => take(list)}>{list.length > 1 ? `Update all ${list.length}` : 'Update'}</button>;
  const line = (u: Update, each = false) => (
    <li key={`${u.kind} ${u.name}`}>
      <span className="name">{u.name}</span>
      <span className="soft steps">{u.to ? <>{u.from}<Icon name="right" size={12} />{u.to}</> : 'Comes in through another package'}</span>
      <span className="grow">{u.closes && <span className="amber">{HOLE[u.closes]}</span>}{u.licence && <span className="amber">Its licence changes from {u.licence[0]} to {u.licence[1]}</span>}</span>
      {u.page && <a className="soft" href={u.page} target="_blank" rel="noreferrer">What’s new</a>}
      {each && button([u])}
    </li>
  );
  const group = (title: string, about: string, list: Update[], each = false, main = false) => list.length > 0 && (
    <div className="pack">
      <header><div><h3>{title}</h3><p className="soft">{about}</p></div>{!each && button(list, main)}</header>
      <ul>{list.map((u) => line(u, each))}</ul>
    </div>
  );
  const parts = [own.length && `${own.length} of your own`, small.length && count(small.length, 'small one', 'small ones'), big.length && count(big.length, 'big one', 'big ones')].filter(Boolean).join(' · ');
  const body = (
    <section className={open ? 'advised packages' : 'advised packages folded'} aria-label="Newer versions of your packages">
      <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="up" /><h2>{count(all.length, 'package has an update', 'packages have an update')}</h2>{!open && <span className="soft cut">{parts}</span>}{!open && holes > 0 && <span className="amber">{count(holes, 'security hole', 'security holes')}</span>}<span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {open && <>
        {group('Your own', 'From your other repos.', own, false, !small.length)}
        {group('Small steps', 'They go in together. One that breaks a test stays out.', small, false, true)}
        {group('Big steps', 'These can change how something works, so each gets its own plan.', big, true)}
        <footer><p className="soft">An update is work like any other: in its own folder, with your tests, and it waits for your yes.</p>
          <button className="button quiet" disabled={busy} title="They come back when there is something newer" onClick={() => act(async () => { await cairvio.packages.later(project); setAll([]); })}>Not now</button></footer>
        {why && <p className="notice" role="status">{why}</p>}
      </>}
    </section>
  );
  return row ? <li>{body}</li> : body;
}
