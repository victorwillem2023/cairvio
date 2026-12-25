import { useEffect, useState } from 'react';
import type { Update } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';
import './packages.css';

const { cairvio } = window;
const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const HOLE = { critical: 'Closes a critical security hole', high: 'Closes a serious security hole', moderate: 'Closes a security hole', low: 'Closes a small security hole' };

export function usePackages(project: string) {
  const [all, setAll] = useState<Update[]>([]);
  useEffect(() => {
    let here = true;
    setAll([]);
    // without the web there is simply nothing to say
    void cairvio.packages.list(project).then((l) => { if (here) setAll(l); }, () => undefined);
    return () => { here = false; };
  }, [project]);
  return { all, setAll };
}

/** A hole that can't wait: it stands above the person's own work. A smaller one waits with the other updates. */
export const isDanger = (u: Pick<Update, 'closes'>) => u.closes === 'critical' || u.closes === 'high';
export const holesSay = (n: number) => count(n, 'package you use has a known security hole', 'packages you use have a known security hole');
export const updatesSay = (n: number) => count(n, 'package has an update', 'packages have an update');
/** The updates that can start with one press: those that go in together, or a single one. */
const together = (all: Update[]) => { const kinds = new Set(all.map((u) => (u.kind === 'inside' ? 'small' : u.kind))); return kinds.size === 1 && (all.length === 1 || !kinds.has('big')); };

/** At the end of a timeline: all of them in one line. */
export function PackageNews({ project, onOpen }: { project: string; onOpen: (id: string) => void }) {
  const { all, setAll } = usePackages(project);
  return all.length ? <li><PackageCard key={project} project={project} all={all} onOpen={onOpen} onLater={() => setAll([])} /></li> : null;
}

/**
 * One quiet line: newer versions of the packages this app uses. Folded until you open it, and a press starts the work.
 * `only`: these are the ones that close a security hole, which stand on their own and say so, or the ones that don't. `first`: open at once.
 */
export function PackageCard({ project, all, only, first = false, onOpen, onLater }: { project: string; all: Update[]; only?: 'holes' | 'rest'; first?: boolean; onOpen: (id: string) => void; onLater: () => void }) {
  const [open, setOpen] = useState(first);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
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
  const alarm = only === 'holes', flip = <span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span>;
  return (
    <section className={open ? 'advised packages' : 'advised packages folded'} aria-label={alarm ? 'Security holes in your packages' : 'Newer versions of your packages'}>
      {alarm ? <div className="hole">
        <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="amber"><Icon name="alert" /></span><h2>{holesSay(all.length)}</h2><span className="soft cut">{all.map((u) => u.name).join(' · ')}</span>{flip}</button>
        {!open && (together(all) ? button(all, true) : <button className="button" onClick={() => setOpen(true)}>See them</button>)}
      </div>
      : <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="up" /><h2>{updatesSay(all.length)}</h2>{!open && <span className="soft cut">{parts}</span>}{!open && holes > 0 && <span className="amber">{count(holes, 'security hole', 'security holes')}</span>}{flip}</button>}
      {open && <>
        {group('Your own', 'From your other repos.', own, false, !small.length)}
        {group('Small steps', 'They go in together. One that breaks a test stays out.', small, false, true)}
        {group('Big steps', 'These can change how something works, so each gets its own plan.', big, true)}
        <footer><p className="soft">An update is work like any other: in its own folder, with your tests, and it waits for your yes.</p>
          <button className="button quiet" disabled={busy} title={alarm ? 'It comes back when there is something newer, or another hole' : 'They come back when there is something newer'} onClick={() => act(async () => { await cairvio.packages.later(project, only && all.map(({ name, kind }) => ({ name, kind }))); onLater(); })}>Not now</button></footer>
      </>}
      {why && <p className="notice" role="status">{why}</p>}
    </section>
  );
}
