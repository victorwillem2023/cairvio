import { useEffect, useRef, useState } from 'react';
import type { ChatBlock, ChatCard, ChatOption, PieceOpen, SessionInfo, SessionView } from '../shared/types';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';
import { said } from './Studio';
import { useUnsent } from './unsent';
import './chatcard.css';

const { cairvio } = window;

function Shot({ session, card, name, alt }: { session: string; card: string; name: string; alt: string }) {
  const [src, setSrc] = useState<string | null>();
  useEffect(() => { let here = true; cairvio.chatCard.picture(session, card, name).then((p) => { if (here) setSrc(p); }, () => { if (here) setSrc(null); }); return () => { here = false; }; }, [session, card, name]);
  return src ? <img src={src} alt={alt} /> : <span className="noshot">{src === null && 'This picture isn’t there anymore'}</span>;
}

const MOST_CALLS = 20;
/** A small working version of the person's own app, closed off from everything around it. */
function Piece({ session, card, name, title }: { session: string; card: string; name: string; title: string }) {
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
      {why ? <span className="noshot" role="alert">{why}</span> : now ? <iframe ref={frame} src={now.page} sandbox="allow-scripts" title={`Try “${title}”`} /> : <span className="noshot"><span className="spin" /></span>}
      {now && <small className="dim">{now.own ? 'Try it. It uses parts of your app.' : 'Try it. It’s only an example, not your app.'}</small>}
    </div>
  );
}

type Given = Record<number, string | string[]>;
/** One of Cairvio's own blocks, with the words of the agent in it. */
function Block({ b, at, session, card, given, onGive }: { b: ChatBlock; at: number; session: string; card: string; given: Given; onGive: (g: Given) => void }) {
  if (b.is === 'text') return <p>{agentSaid(b.say)}</p>;
  if (b.is === 'points') return <ul className="lines-of">{b.points.map((p, i) => <li key={i}>{agentSaid(p)}</li>)}</ul>;
  if (b.is === 'picture') return <figure><Shot session={session} card={card} name={b.picture} alt={b.say} />{b.say && <figcaption className="soft">{agentSaid(b.say)}</figcaption>}</figure>;
  if (b.is === 'ask') return <label><span>{agentSaid(b.say)}</span><input placeholder="Your answer" value={(given[at] ?? '') as string} onChange={(e) => onGive({ ...given, [at]: e.target.value })} /></label>;
  const picked = (given[at] ?? []) as string[];
  const press = (name: string) => onGive({ ...given, [at]: picked.includes(name) ? picked.filter((n) => n !== name) : b.many ? [...picked, name] : [name] });
  const tries = b.from.some((o) => o.piece);
  const pick = (o: ChatOption) => <button key={o.name} aria-pressed={picked.includes(o.name)} onClick={() => press(o.name)}>{o.picture && !o.piece && <Shot session={session} card={card} name={o.picture} alt="" />}<strong>{agentSaid(o.name)}{o.name === b.advise && <small className="soft"> advised</small>}</strong>{o.says && <span className="soft">{agentSaid(o.says)}</span>}</button>;
  return (
    <div className="choose" role="group" aria-label={agentSaid(b.say)}>
      <span>{agentSaid(b.say)}{b.many && <span className="soft"> You can pick more than one.</span>}{b.why && <small className="soft">{agentSaid(b.why)}</small>}</span>
      <div className={tries ? 'ways tries' : b.from.some((o) => o.says || o.picture) ? 'ways' : 'short'}>{b.from.map((o) => (o.piece ? <div key={o.name} className="to-try"><Piece session={session} card={card} name={o.piece} title={agentSaid(o.name)} />{pick(o)}</div> : pick(o)))}</div>
    </div>
  );
}

/** A card that can't be shown may have held a question, so it never goes away without a word. */
export function LostCard({ session }: { session: string }) {
  const [why, setWhy] = useState('');
  return (
    <li className="report chatcard">
      <div className="stored"><span>The agent made a card that can’t be shown.</span><button className="button small" onClick={() => { setWhy(''); cairvio.chatCard.words(session).catch((e) => setWhy(said(e))); }}>Ask me in words</button></div>
      {why && <p className="red" role="alert">{why}</p>}
    </li>
  );
}

/** A card the agent put together from Cairvio's blocks. What its button does is always one of the two things Cairvio knows. */
export function ChatCardRow({ view, now, sessions, onSession }: { view: SessionView; now: ChatCard; sessions: SessionInfo[]; onSession: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [given, setGiven, clear] = useUnsent<Given>(`${view.id} ${now.id}`, () => Object.fromEntries(now.blocks.flatMap((b, i) => (b.is === 'choose' && b.advise ? [[i, [b.advise]]] : []))));
  const press = async (run: () => Promise<unknown>) => { setBusy(true); setWhy(''); try { await run(); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const failed = why && <p className="red" role="alert">{why}</p>;
  if (now.choice === 'yes') {
    // it can be started from the board as well
    if (sessions.some((s) => s.project === view.project && s.card === now.number)) return null;
    const free = view.stages.includes('commit');
    return (
      <li className="report chatcard">
        <div className="stored">
          <span className="green"><Icon name="ok" size={14} />{agentSaid(now.title)}<span className="soft">{free ? 'waits on your board' : 'is on your board'}</span></span>
          {free && <button className="button small" disabled={busy} onClick={() => void press(async () => { const id = await cairvio.chatCard.start(view.id, now.id); if (id) onSession(id); })}>{busy && <span className="spin" />}Start it</button>}
        </div>
        {failed}
      </li>
    );
  }
  const board = now.button === 'board', any = Object.values(given).some((g) => (typeof g === 'string' ? g.trim() : g.length));
  return (
    <li className="report chatcard">
      <div className="blocks">
        {board && <small className="dim">{now.kind === 'bug' ? 'Something else to repair' : 'Something new'}</small>}
        <strong className="title">{agentSaid(now.title)}</strong>
        {now.blocks.map((b, i) => <Block key={i} b={b} at={i} session={view.id} card={now.id} given={given} onGive={setGiven} />)}
        {failed}
        <span className="keep-or">
          <button className="button small" disabled={busy} onClick={() => void press(() => cairvio.chatCard.later(view.id, now.id).then(clear))}>Not now</button>
          <button className="button small main" disabled={busy || (!board && !any)} onClick={() => void press(() => (board ? cairvio.chatCard.board(view.id, now.id) : cairvio.chatCard.answer(view.id, now.id, given).then(clear)))}>{busy ? <span className="spin" /> : board && <Icon name="plus" size={14} />}{board ? 'Add to the board' : 'Send my answer'}</button>
        </span>
      </div>
    </li>
  );
}
