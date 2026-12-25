import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { ChatOption, PieceOpen } from '../shared/types';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';
import { said } from './Studio';

const { cairvio } = window;
const MOST_CALLS = 20;

/** A small working version of the person's own app, closed off from everything around it. `play`: it gets the keys as soon as it is there. */
export function Piece({ session, card, name, title, play }: { session: string; card: string; name: string; title: string; play?: boolean }) {
  const [now, setNow] = useState<PieceOpen>();
  const frame = useRef<HTMLIFrameElement>(null);
  const [why, setWhy] = useState('');
  useEffect(() => { let here = true; cairvio.chatCard.piece(session, card, name).then((p) => { if (here) setNow(p); }, (e) => { if (here) setWhy(said(e)); }); return () => { here = false; }; }, [session, card, name]);
  // nothing here listens to it, so one that keeps calling only slows the window down
  useEffect(() => {
    let calls = 0;
    const heard = (e: MessageEvent) => { if (e.source && e.source === frame.current?.contentWindow && ++calls > MOST_CALLS) { setNow(undefined); setWhy('This version kept calling Cairvio, so it was stopped.'); } };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, []);
  return (
    <div className="tryout">
      {why ? <span className="noshot" role="alert">{why}</span> : now ? <iframe ref={frame} src={now.page} sandbox="allow-scripts" title={`Try “${title}”`} onLoad={() => { if (play) frame.current?.focus(); }} /> : <span className="noshot"><span className="spin" /></span>}
      {now && <small className="dim">{now.own ? 'Try it. It uses parts of your app.' : 'Try it. It’s only an example, not your app.'}</small>}
    </div>
  );
}

/** The versions one at a time, with room to play. */
export function Large({ session, card, from, first, picked, onPick, onClose }: { session: string; card: string; from: ChatOption[]; first: string; picked: string[]; onPick: (name: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(first);
  /** Another number starts the same one again. */
  const [again, setAgain] = useState(0);
  // the person's own app lies above the page, and would hide this. Closed before it goes, it gives the keys back to the button that opened it
  useLayoutEffect(() => { const el = box.current; el?.showModal(); void cairvio.app.cover(true); return () => { el?.close(); void cairvio.app.cover(false); }; }, []);
  const shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => cairvio.chatCard.onEscape(() => shut.current()), []);
  /** Only beside it, and not between its rows: that would end a game that is going on. */
  const beside = (e: MouseEvent) => { const r = box.current!.getBoundingClientRect(); return e.target === box.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  const now = from.find((o) => o.name === at) ?? from[0]!;
  return (
    <dialog className="trycard large" ref={box} aria-label="Play it large" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (beside(e)) onClose(); }}>
      <div className="large-top">
        <div className="large-ways" role="group" aria-label="Which one">{from.map((o) => <button key={o.name} className="button small quiet" aria-pressed={o === now} onClick={() => setAt(o.name)}>{picked.includes(o.name) && <span className="green"><Icon name="ok" size={14} /></span>}{agentSaid(o.name)}</button>)}</div>
        <button className="button small quiet" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button>
      </div>
      <Piece key={`${now.name} ${again}`} session={session} card={card} name={now.piece!} title={agentSaid(now.name)} play />
      <div className="large-end">
        <span className="soft">{now.says && agentSaid(now.says)}</span>
        <button className="button small" onClick={() => setAgain((n) => n + 1)}>Start again</button>
        <button className="button small main" onClick={() => { onPick(now.name); onClose(); }}>Pick this one</button>
      </div>
    </dialog>
  );
}
