import { useEffect, useState } from 'react';
import type { Brought, Doing, EverywhereNow, Online } from '../shared/everywhere';
import { Icon } from './Icon';
import { day } from './Scripts';
import { said } from './Studio';

const { cairvio } = window;
/** What GitHub said last time, so the list is there at once while it is asked again. */
let before: Online | null = null;
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "a, b and c" */
const row = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);

/** One project on its way here, and what stands here once it came. */
export function useBringing() {
  const [doing, setDoing] = useState<Doing | null>(null), [came, setCame] = useState<Brought | null>(null), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  useEffect(() => cairvio.everywhere.onDoing(setDoing), []);
  const run = async <T,>(what: () => Promise<T>) => { setBusy(true); setWhy(''); try { return await what(); } catch (e) { setWhy(said(e)); return null; } finally { setBusy(false); setDoing(null); } };
  return { doing, busy, why, came, run, bring: async (address: string) => { const b = await run(() => cairvio.everywhere.bring(address)); if (b) { before = null; setCame(b); } } };
}
export type Way = ReturnType<typeof useBringing>;

/** What goes on now, with a way to stop it. */
export function Going({ way }: { way: Way }) {
  if (way.why) return <p className="notice" role="alert">{way.why}</p>;
  if (!way.busy) return null;
  return (
    <div className="going" role="status"><span className="spin" /><span className="grow">{way.doing?.say ?? 'One moment'}{way.doing?.code && <strong className="code">{way.doing.code}</strong>}</span>
      <button className="button small" onClick={() => void cairvio.everywhere.stop()}>Stop</button></div>
  );
}

/** Asks GitHub for the list, and signs in when nobody is. */
export function useOnline(way: Way) {
  const [now, setNow] = useState<Online | null>(before);
  const take = (o: Online | null) => { if (o) { before = o; setNow(o); } };
  useEffect(() => { let here = true; cairvio.everywhere.online().then((o) => { if (here) take(o); }, () => { if (here) take({ state: 'away', list: [] }); }); return () => { here = false; }; }, []);
  return { now, connect: () => void way.run(cairvio.everywhere.connect).then(take), get: () => void way.run(cairvio.everywhere.get).then(take) };
}
export function Connect({ online: { now, connect, get }, busy, about }: { online: ReturnType<typeof useOnline>; busy: boolean; about: string }) {
  if (busy || (now?.state !== 'out' && now?.state !== 'none')) return null;
  return (
    <div className="connect"><Icon name="web" /><span className="name">{about}<small>{now.state === 'none' ? 'GitHub has a small program of its own for this, and it isn’t on this computer yet.' : 'You sign in at GitHub, in your own browser. Cairvio never sees your password.'}</small></span>
      <button className="button main" onClick={now.state === 'none' ? get : connect}>{now.state === 'none' ? 'Get it' : 'Connect GitHub'}</button></div>
  );
}

/** The person's projects at GitHub that aren't on this computer. `here`: what was found on it, `sure`: all of it was looked through. */
export function OnlineRows({ here, sure, words, way, onMany }: { here: { key?: string }[]; sure: boolean; words: string[]; way: Way; onMany: (n: number) => void }) {
  const online = useOnline(way), { now } = online, has = new Set(here.map((f) => f.key)), list = (now?.list ?? []).filter((p) => !has.has(p.key));
  useEffect(() => onMany(list.length), [list.length]);
  const seen = list.filter((p) => words.every((w) => p.repo.toLowerCase().includes(w)));
  return (
    <>
      <Going way={way} />
      {!now && <p className="soft" role="status"><span className="spin" /> Asking GitHub for your projects</p>}
      {now?.state === 'away' && <p className="soft">GitHub gives no answer now, so your projects there aren’t in this list.</p>}
      <Connect online={online} busy={way.busy} about="Your projects on GitHub can stand here too" />
      {seen.length > 0 && <>
        <h3>{sure ? 'On GitHub, not on this computer yet' : 'On GitHub'}</h3>
        <ul className="online">{seen.map((p) => (
          <li key={p.repo}><Icon name="web" /><span className="name">{p.name}<small title={p.repo}>{[p.repo.split('/')[0] === now?.who ? '' : p.repo.split('/')[0], p.open ? 'Public' : 'Private', p.at ? `changed ${day(p.at)}` : ''].filter(Boolean).join(' · ')}</small></span>
            <button className="button small" disabled={way.busy} aria-label={`Bring ${p.name} here`} onClick={() => void way.bring(p.address)}>Bring it here</button></li>
        ))}</ul>
      </>}
    </>
  );
}

/** A project anywhere else: git asks for the sign-in itself. */
export function Address({ way }: { way: Way }) {
  const [on, setOn] = useState(false), [url, setUrl] = useState('');
  if (!on) return <button className="link other" onClick={() => setOn(true)}>Paste an address, also of GitLab, Bitbucket or Azure DevOps</button>;
  return (
    <form className="address" onSubmit={(e) => { e.preventDefault(); if (url.trim() && !way.busy) void way.bring(url); }}>
      <input autoFocus value={url} aria-label="The address of the project" placeholder="https://gitlab.com/you/project" onChange={(e) => setUrl(e.target.value)} />
      <button className="button" disabled={!url.trim() || way.busy}>Bring it here</button>
    </form>
  );
}

const PACKAGES: Record<Brought['packages'], [ok: boolean, words: string] | null> = {
  in: [true, 'Its packages are in'], none: null,
  wait: [false, 'Its packages aren’t in yet. They can run something on your computer, so ask an agent to put them in when you trust this project'],
  failed: [false, 'Its packages couldn’t be put in. Ask an agent to look at it'],
};
/** What stands here now, and the one thing that is left for the person. */
export function Arrived({ came, onOpen }: { came: Brought; onOpen: (path: string) => Promise<void> }) {
  const [why, setWhy] = useState('');
  const lines: [boolean, string][] = [
    [true, came.parts.length ? `${came.name}, with ${row(came.parts)} beside it` : came.path],
    ...(came.missed.length ? [[false, `${row(came.missed)} couldn’t come along. ${came.name} uses ${came.missed.length === 1 ? 'it' : 'them'}`] as [boolean, string]] : []),
    ...(PACKAGES[came.packages] ? [PACKAGES[came.packages]!] : []),
    came.boards ? [true, 'The boards and drawings your other computers sent'] : [false, 'Boards and drawings stay on the computer where you made them, until you keep them together under Settings, Other computers'],
  ];
  return (
    <section className="nearby arrived" aria-label={`${came.name} is here`}>
      <h3 className="big-line">{came.name} is here</h3>
      <ul>{lines.map(([ok, text]) => <li key={text}><Icon name={ok ? 'ok' : 'alert'} size={16} /><span className={ok ? '' : 'soft'}>{text}</span></li>)}</ul>
      {came.keys && <div className="connect"><Icon name="alert" /><span className="name">This project can use settings of your own<small>They go in a file called .env. That can hold keys, so it doesn’t come along. {came.name} says it can use {row(came.keys.names.slice(0, 3))}{came.keys.names.length > 3 ? ` and ${came.keys.names.length - 3} more` : ''}.</small></span>
        <button className="button" onClick={() => cairvio.everywhere.keys(came.path).catch((e) => setWhy(said(e)))}>Fill them in</button></div>}
      {why && <p className="notice" role="alert">{why}</p>}
      <div className="choices"><button className="button main" autoFocus onClick={() => onOpen(came.path).catch((e) => setWhy(said(e)))}>Open {came.name}</button></div>
    </section>
  );
}

export function useEverywhere() {
  const [now, setNow] = useState<EverywhereNow | null>(null);
  useEffect(() => { let here = true; void cairvio.everywhere.now().then((n) => { if (here) setNow(n); }, () => undefined); const off = cairvio.everywhere.onChange(setNow); return () => { here = false; off(); }; }, []);
  return [now, setNow] as const;
}
export const left = (w: { steps: number; files: number }) => row([...(w.steps ? [many(w.steps, 'saved step')] : []), ...(w.files ? [`${many(w.files, 'file')} not saved yet`] : [])]);
export const seenAt = (at: number) => `${day(at)} at ${new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

/** Work on this project that another computer of the person's still has. */
export function Elsewhere({ project, onOpen }: { project: string; onOpen: (id: string) => void }) {
  const [now] = useEverywhere(), [why, setWhy] = useState(''), [busy, setBusy] = useState(false);
  const all = now?.elsewhere.filter((w) => w.path === project) ?? [];
  if (!all.length) return null;
  const go = async (topic: string) => { setBusy(true); setWhy(''); try { onOpen(await cairvio.everywhere.goOn(project, topic)); } catch (e) { setWhy(said(e)); } setBusy(false); };
  return (
    <section className="elsewhere" aria-label="Work on your other computers"><ul>{all.map((w) => (
      <li key={`${w.computer} ${w.topic}`}><Icon name="alert" /><span className="name">“{w.title}” isn’t finished on {w.computer}<small>{left(w)}, seen there {seenAt(w.at)}. {w.sent ? 'It was sent along, so you can go on here.' : 'You can’t have it here until that computer sends it.'}</small></span>
        {w.sent && <button className="button" disabled={busy} onClick={() => void go(w.topic)}>Go on here</button>}</li>
    ))}</ul>{why && <p className="notice" role="alert">{why}</p>}</section>
  );
}
