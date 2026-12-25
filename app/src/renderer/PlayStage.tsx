import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as Press } from 'react';
import { likeAt } from '../shared/likes-on-card';
import type { ChatOption, PieceOpen } from '../shared/types';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';
import { said } from './Studio';
import './playstage.css';

const { cairvio } = window;
const MOST_CALLS = 20;

type Opened = Record<string, { now?: PieceOpen; why?: string }>;
/** Puts the versions of a card together, each file once. */
function usePieces(session: string, card: string, names: string[]): Opened {
  const [all, setAll] = useState<Opened>({});
  const which = [...new Set(names)].join('\n');
  useEffect(() => {
    let here = true;
    setAll({});
    const add = (name: string, one: Opened[string]) => { if (here) setAll((was) => ({ ...was, [name]: one })); };
    for (const name of which.split('\n')) cairvio.chatCard.piece(session, card, name).then((now) => add(name, { now }), (e) => add(name, { why: said(e) }));
    return () => { here = false; };
  }, [session, card, which]);
  return all;
}

/** A small working version of the person's own app, closed off from everything around it. `small`: a picture of it, that nobody touches. */
function Frame({ one, way, title, small, onReady }: { one: Opened[string] | undefined; way: number; title: string; small?: boolean; onReady?: (frame: HTMLIFrameElement) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [stopped, setStopped] = useState(false);
  // nothing here listens to it, so one that keeps calling only slows the window down
  useEffect(() => {
    let calls = 0;
    const heard = (e: MessageEvent) => { if (e.source && e.source === frame.current?.contentWindow && ++calls > MOST_CALLS) setStopped(true); };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, []);
  const why = stopped ? 'This version kept calling Cairvio, so it was stopped.' : one?.why;
  if (why) return small ? null : <span className="play-none" role="alert">{why}</span>;
  if (!one?.now) return small ? null : <span className="play-none"><span className="spin" /></span>;
  return <iframe ref={frame} className={small ? 'little' : undefined} src={`${one.now.page}#${way}${small ? 's' : 'f'}`} sandbox="allow-scripts" title={title} {...(small ? { inert: true } : {})} onLoad={() => { if (frame.current) onReady?.(frame.current); }} />;
}

interface Ways { session: string; card: string; /** `place`: where it stands among all options of the question. */ from: (ChatOption & { place: number })[]; picked: string[]; block: number }

/** What stands in the talk: a look at the first way, and the way to the stage. */
export function Cover({ session, card, from, picked, onOpen, still }: Ways & { onOpen: () => void; /** The stage is open, so this one rests. */ still: boolean }) {
  const all = usePieces(session, card, [from[0]!.piece!]), at = Math.max(0, from.findIndex((o) => picked.includes(o.name) && o.piece === from[0]!.piece));
  const many = ['', '', 'both', 'all three'][from.length] ?? 'all of them';
  return (
    <div className="play-cover">
      {!still && <Frame one={all[from[0]!.piece!]} way={from[at]!.place} title="" small />}
      <div className="play-over"><strong>{from.map((o) => agentSaid(o.name)).join(', ')}</strong><button type="button" className="button main" onClick={onOpen}>Play {many}</button></div>
    </div>
  );
}

/** The versions on a stage of their own: one fills the window, the others stand under it, and the person switches while they play. */
export function Stage({ session, card, from, picked, block, likes, onLikes, onTake, onClose }: Ways & { likes: string[]; onLikes: (likes: string[]) => void; onTake: (name: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), game = useRef<HTMLIFrameElement>(null), wants = useRef(true);
  const [at, setAt] = useState(() => Math.max(0, from.findIndex((o) => picked.includes(o.name))));
  const all = usePieces(session, card, from.map((o) => o.piece!)), now = from[at]!, one = all[now.piece!];
  // the person's own app lies above the page, and would hide this. Closed before it goes, it gives the keys back to the button that opened it
  useLayoutEffect(() => { const el = box.current; el?.showModal(); void cairvio.app.cover(true); return () => { el?.close(); void cairvio.app.cover(false); }; }, []);
  const key = (k: string) => { if (k === 'Escape') onClose(); else if (from[Number(k) - 1]) { wants.current = true; setAt(Number(k) - 1); } };
  const hear = useRef(key);
  hear.current = key;
  useEffect(() => {
    const down = (e: KeyboardEvent) => { const k = /^(?:Digit|Numpad)([1-3])$/.exec(e.code)?.[1]; if (k && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) hear.current(k); }, off = cairvio.chatCard.onKey((k) => hear.current(k));
    window.addEventListener('keydown', down);
    return () => { window.removeEventListener('keydown', down); off(); };
  }, []);
  /** After a press with the mouse the game has the keys again. Whoever walks through the buttons with the keys stays there. */
  const back = (e: Press) => { if (e.detail) game.current?.focus(); };
  // by its place, because two ways can have the same words
  const id = (o: Ways['from'][number], n: number) => likeAt(block, o.place, n), like = (l: string) => onLikes(likes.includes(l) ? likes.filter((x) => x !== l) : [...likes, l]);
  const along = from.flatMap((o) => (o.likes ?? []).filter((_, n) => likes.includes(id(o, n))));
  return (
    <dialog className="playstage" ref={box} aria-label="Play them" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="play-game">
        <Frame key={now.piece} one={one} way={now.place} title={agentSaid(now.name)} onReady={(f) => { game.current = f; if (wants.current) f.focus(); }} />
        <div className="play-over at-top"><span>{one?.now?.own ? 'A sketch with parts of your app.' : 'A sketch of the feeling.'} What you have stays as it is.</span><span className="play-keys"><kbd>1</kbd>{from.length > 1 && <kbd>2</kbd>}{from.length > 2 && <kbd>3</kbd>} switch while you play</span><button type="button" className="button small" onClick={onClose}><Icon name="close" size={14} />Close</button></div>
        <div className="play-over at-name" aria-live="polite"><h2>{agentSaid(now.name)}</h2>{now.says && <p>{agentSaid(now.says)}</p>}</div>
        {now.likes && <div className="play-over at-likes" role="group" aria-label="What you like"><span>Press what you like while you play</span>{now.likes.map((l, n) => <button type="button" key={l} className="play-chip" aria-pressed={likes.includes(id(now, n))} onClick={(e) => { like(id(now, n)); back(e); }}>{agentSaid(l)}</button>)}</div>}
      </div>
      <div className="play-strip">
        {from.map((o, i) => <button type="button" key={o.name} className="play-way" aria-pressed={i === at} onClick={(e) => { wants.current = e.detail > 0; setAt(i); back(e); }}><Frame one={all[o.piece!]} way={o.place} title="" small /><b>{i + 1}</b><span>{agentSaid(o.name)}</span></button>)}
        <p className="soft">{along.length ? `You take along: ${along.map(agentSaid).join(', ')}` : from.some((o) => o.likes) ? 'What you like in the others can come along.' : ''}</p>
        <button type="button" className="button main" onClick={() => onTake(now.name)}>Take this one</button>
      </div>
    </dialog>
  );
}
