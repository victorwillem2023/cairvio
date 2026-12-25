import { useEffect, useRef, useState } from 'react';
import { nameOf, suggest, type Act, type Goes, type PathNow, type Suggestion } from '../shared/path';
import { Icon } from './Icon';
import { said } from './Notes';

const { cairvio } = window;

/** What the buttons of the path need from the page they stand on. */
export interface Ways { onPlace: (to: Goes | 'project') => void; onOpen: (id: string) => void; /** Shows the three lines about the project; left out: on the page of the project. */ onLines?: () => void }
/** A button on another page led to the three lines, so the page of the project opens there. */
export const toLines = { wanted: false };

/** How far the project is, and the one thing that makes sense now. `path`: left out for a part that has no path of its own. */
export function usePath(path: string | undefined, places: readonly string[], cards: number | null) {
  const [at, setAt] = useState<{ of: string; now: PathNow } | null>(null);
  const [why, setWhy] = useState('');
  const open = useRef(path);
  open.current = path;
  const take = (of: string, ask: Promise<PathNow>, quiet = false) => ask.then((now) => { if (open.current === of) { setAt({ of, now }); setWhy(''); } }, (e) => { if (!quiet && open.current === of) setWhy(said(e)); });
  useEffect(() => { setWhy(''); if (path) void take(path, cairvio.path.get(path), true); }, [path]);
  const now = at && at.of === path ? at.now : null;
  return {
    again: () => { if (path) void take(path, cairvio.path.get(path), true); },
    next: now && suggest(now, places, cards), why,
    done: (s: Suggestion) => { if (path) void take(path, cairvio.path.done(path, nameOf(s), s.print)); },
    cover: now?.cover, send: now?.facts.send,
    putCover: (key: string) => { if (path) void take(path, cairvio.path.cover(path, key)); },
    ready: now !== null,
    later: (s: Suggestion) => { if (path) void take(path, cairvio.path.later(path, nameOf(s), s.print)); },
  };
}

/** Does what a button of the path says. One press at a time. */
export function useAct(project: string, { onPlace, onOpen, onLines }: Ways) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const act = async (a: Act) => {
    if ('to' in a) { onPlace(a.to); return; }
    if ('lines' in a) { if (onLines) onLines(); else { toLines.wanted = true; onPlace('project'); } return; }
    setBusy(true); setWhy('');
    if ('show' in a) { await cairvio.path.show(project).catch((e: unknown) => setWhy(said(e))); setBusy(false); return; }
    try { onOpen('app' in a ? await cairvio.live.begin(project) : await cairvio.begin({ project, ...a.start })); } catch (e) { setWhy(said(e)); }
    setBusy(false);
  };
  return { act, busy, why };
}

/** The suggestion large, above a board without cards: there it is all there is to do. */
export function PathCard({ s, busy, why, onAct, onLater }: { s: Suggestion; busy: boolean; why: string; onAct: () => void; onLater: () => void }) {
  return (
    <div className="front">
      <section className="goon blue" aria-label="What comes next">
        <div><p className="why">Cairvio suggests</p><h2>{s.title}</h2><p className="soft">{s.why}</p>{why && <p className="red" role="alert">{why}</p>}</div>
        <button className="button quiet" title="It stays away until something changes" onClick={onLater}>Not now</button>
        <button className="button main-one" disabled={busy} onClick={onAct}>{busy && <span className="spin" />}{s.button}</button>
      </section>
    </div>
  );
}

/** The same suggestion as a line above the board. */
export function PathLine({ s, busy, why, first, onAct, onLater }: { s: Suggestion; busy: boolean; why: string; first: boolean; onAct: () => void; onLater: () => void }) {
  const [open, setOpen] = useState(first);
  return (
    <li className="report wanted">
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="light" /></span><span className="name">{s.title}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && <div className="idea"><p className="soft">{s.why}</p>{why && <p className="red" role="alert">{why}</p>}<span className="keep-or"><button className="button small" title="It stays away until something changes" onClick={onLater}>Not now</button><button className="button small main" disabled={busy} onClick={onAct}>{busy && <span className="spin" />}{s.button}</button></span></div>}
    </li>
  );
}
