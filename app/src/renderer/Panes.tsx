import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaneOpen, PanesNow } from '../shared/pane';
import { Large } from './Collection';
import { Icon } from './Icon';
import { said } from './Notes';
import './panes.css';

const { cairvio } = window;
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** A window on a part, large. `open` gives the page, for one change when that is asked. */
export function PaneView({ title, does, open, onClose, onSession, onDrop }: { title: string; does?: string; open: (change?: string) => Promise<PaneOpen>; onClose: () => void; onSession?: (id: string) => void; onDrop?: () => void }) {
  const [now, setNow] = useState<PaneOpen>();
  const [asked, setAsked] = useState<string>();
  const [why, setWhy] = useState('');
  const [sure, setSure] = useState(false);
  /** Which changes did nothing to the code that runs here, as far as that was looked at. */
  const [same, setSame] = useState<string[]>([]);
  const turn = useRef(0), get = useRef(open);
  const show = useCallback((change?: string) => {
    const mine = ++turn.current;
    setAsked(change); setWhy(''); setNow((n) => n && { ...n, page: '' });
    get.current(change).then((n) => { if (mine === turn.current) { setNow(n); setAsked(n.change); setSame((s) => [...s, ...n.changes.flatMap((c) => (c.same ? [c.id] : []))]); } }, (e) => { if (mine === turn.current) { setNow((n) => n && { ...n, page: '' }); setWhy(said(e)); } });
  }, []);
  useEffect(() => {
    show();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { turn.current++; window.removeEventListener('keydown', key); };
    // opened once: what the page around it does meanwhile changes nothing here
  }, []);
  const change = now?.changes.find((c) => c.id === asked);
  return (
    <Large name={title} onClose={onClose} beside={<>
      {change?.session && onSession && <button className="button" onClick={() => onSession(change.session!)}>Open the session</button>}
      {onDrop && (sure ? <><span className="soft">Your app stays as it is.</span><button className="button" onClick={onDrop}>Throw this window away</button></> : <button className="button quiet" onClick={() => setSure(true)}>Throw away</button>)}
    </>}>
      <div className={`paper pane ${now?.changes.length ? 'with' : ''}`}>
        <header><h2>{title}</h2>{does && <p className="soft">{does}</p>}</header>
        {now && now.changes.length > 0 && <nav aria-label="Which change">{now.changes.map((c) => <button key={c.id} aria-pressed={c.id === asked} title={c.title} onClick={() => show(c.id)}><span>{c.title}</span><small className={c.session ? 'amber' : 'dim'}>{c.session ? 'Not in your project yet' : `${c.at ? day(c.at) : ''}${same.includes(c.id) ? ', same code' : ''}`}</small></button>)}</nav>}
        <div className="glass">
          {now?.note && now.page && <p className="soft">{now.note}</p>}
          {why ? <p className="notice" role="alert">{why}</p> : now?.page ? <iframe key={now.page} src={now.page} sandbox="allow-scripts" title={`Window on ${title}`} /> : <p className="thinking soft"><span className="spin" />Getting the code of before and after</p>}
        </div>
      </div>
    </Large>
  );
}

/** The windows of a project, and the one that is worth making. Nothing stands here when there is neither. */
export function Panes({ project, onSession }: { project: string; onSession: (id: string) => void }) {
  const [now, setNow] = useState<PanesNow>();
  const [open, setOpen] = useState<string>();
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let here = true;
    const read = () => void cairvio.panes.list(project).then((n) => { if (here) setNow(n); }, () => undefined);
    setNow(undefined); setOpen(undefined); setWhy(''); read();
    const off = [cairvio.panes.onChange((p) => { if (p === project) read(); }), cairvio.finds.onChange(read)];
    return () => { here = false; for (const o of off) o(); };
  }, [project]);
  const answer = async (yes: boolean) => {
    setBusy(true); setWhy('');
    try { const session = await cairvio.panes.idea(project, now!.idea!.find, yes); if (session) { onSession(session); return; } setNow(await cairvio.panes.list(project)); } catch (e) { setWhy(said(e)); }
    setBusy(false);
  };
  if (!now || (!now.panes.length && !now.idea)) return null;
  const pane = now.panes.find((p) => p.id === open), { idea } = now;
  return (
    <>
      {idea && <section className="report wanted pane-idea"><div className="idea">
        <div><strong>You can’t really see what changes in “{idea.name}”</strong><p className="soft">It changed {idea.times} times in the last month, and the app doesn’t show it well. A window lets you see {idea.shows}, before and after each change. Your app stays as it is.</p></div>
        {why && <p className="red" role="alert">{why}</p>}
        <span className="keep-or"><button className="button small" disabled={busy} title="It isn’t suggested again" onClick={() => void answer(false)}>Not needed</button><button className="button small main" disabled={busy} onClick={() => void answer(true)}>Make a window</button></span>
      </div></section>}
      {now.panes.length > 0 && <section className="panes"><h2>Windows</h2><ul>{now.panes.map((p) => (
        <li key={p.id}><button onClick={() => (p.session ? onSession(p.session) : setOpen(p.id))}><span className="blue"><Icon name={p.why ? 'alert' : 'see'} /></span><span className="grow"><strong>{p.title}</strong><span className="soft">{p.why ?? p.does}</span></span>{p.session && !p.why && <span className="spin" />}<Icon name="right" size={14} /></button></li>
      ))}</ul></section>}
      {pane && <PaneView title={pane.title} does={pane.does} open={(change) => cairvio.panes.open(project, pane.id, change)} onClose={() => setOpen(undefined)} onSession={onSession} onDrop={() => { setOpen(undefined); void cairvio.panes.drop(project, pane.id).then(setNow, (e) => setWhy(said(e))); }} />}
    </>
  );
}
