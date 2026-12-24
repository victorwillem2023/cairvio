import { useEffect, useRef, useState } from 'react';
import type { ChatBlock, ChatCard, ChatOption, FindRow, FindsNow, LivesIn, PieceOpen, SessionInfo, SessionView } from '../shared/types';
import { startsWhen } from '../shared/followup';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';
import { said } from './Studio';
import { useUnsent } from './unsent';
import './chatcard.css';
import './followup.css';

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

const LIVES: [LivesIn, string, string][] = [
  ['game', 'Only in this game', 'It becomes a card on your board.'],
  ['shelf', 'In your other games too', 'Built here first. Once it works, it goes in your Collection.'],
  ['skill', 'As a skill for the agent', 'Not a part of the game. The agent learns to do it, in every project.'],
];
/** Where it would live. The words are Cairvio's own, so they always mean the same. */
function Lives({ advised, now, onPick }: { advised: LivesIn; now: LivesIn; onPick: (l: LivesIn) => void }) {
  return (
    <div className="choose" role="group" aria-label="Where should it live?">
      <span>Where should it live?</span>
      <div className="ways">{LIVES.map(([id, name, says]) => <button key={id} aria-pressed={now === id} onClick={() => onPick(id)}><strong>{name}{id === advised && <small className="soft"> advised</small>}</strong><span className="soft">{says}</span></button>)}</div>
    </div>
  );
}

/** The system this work built that the person chose to keep for other games, once it is on main. */
export function keptOf(view: SessionView, sessions: SessionInfo[], now: FindsNow | undefined): { card: ChatCard; find: FindRow } | undefined {
  if (view.card === undefined) return undefined;
  const all = sessions.filter((s) => s.project === view.project).flatMap((s) => s.cards ?? []).flatMap((card) => { const find = card.number === view.card && now?.finds.find((f) => f.id === card.idea?.found); return find ? [{ card, find }] : []; });
  return all.find((k) => !k.find.into) ?? all[0];
}

/** It can go in the Collection now, in the same way as on "Found in your projects". */
export function KeepSystem({ card, find, onNow, onSession }: { card: ChatCard; find: FindRow; onNow: (now: FindsNow) => void; onSession: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const act = async (run: () => Promise<void>) => { setBusy(true); setWhy(''); try { await run(); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const go = () => act(async () => {
    if (find.into) { onSession(find.into); return; }
    const next = await cairvio.finds.save(find.id), into = next.finds.find((f) => f.id === find.id)?.into;
    onNow(next);
    if (into) onSession(into);
  });
  return (
    <li className="report chatcard">
      <div className="stored"><span>{card.title}<span className="soft">{find.into ? 'is copied for your Collection' : 'works in this game. Keep it for your other games?'}</span></span>{!find.into && <button className="button small quiet" disabled={busy} title="It isn’t brought up again" onClick={() => void act(async () => onNow(await cairvio.finds.no(find.id)))}>Not needed</button>}<button className="button small" disabled={busy} onClick={() => void go()}>{busy && <span className="spin" />}{find.into ? 'Follow it' : 'Put it in my Collection'}</button></div>
      {why && <p className="red" role="alert">{why}</p>}
    </li>
  );
}

/** A card the agent put together from Cairvio's blocks. What its button does is always one of the two things Cairvio knows. */
export function ChatCardRow({ view, now, sessions, onSession }: { view: SessionView; now: ChatCard; sessions: SessionInfo[]; onSession: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [given, setGiven, clear] = useUnsent<Given>(`${view.id} ${now.id}`, () => Object.fromEntries(now.blocks.flatMap((b, i) => (b.is === 'choose' && b.advise ? [[i, [b.advise]]] : []))));
  const [lives, setLives] = useState<LivesIn>(now.idea?.lives ?? 'game');
  const press = async (run: () => Promise<unknown>) => { setBusy(true); setWhy(''); try { await run(); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const failed = why && <p className="red" role="alert">{why}</p>;
  if (now.asked) {
    const child = sessions.find((s) => s.id === now.into), built = Boolean(child && (child.stages.length || child.changes?.length || child.loose)), title = `“${agentSaid(now.title)}”`;
    if (now.into && !child) return null;
    const keep = now.choice && !built && !view.stages.includes('commit') && <button className="button quiet" disabled={busy} title="It is made in this chat, and its card goes away" onClick={() => void press(() => cairvio.chatCard.keep(view.id, now.id))}>Keep it here</button>;
    return (
      <li className="report followup">
        {now.choice ? <Icon name={now.into ? 'start' : 'board'} size={18} /> : <span className="spin" />}
        <p><strong>{now.into ? `${title} has started` : now.choice ? `${title} is a card of its own now` : `${title} gets a card of its own`}</strong><span className="soft">{now.into ? 'It begins in a fresh chat, and knows what was said in this one.' : now.waits ? startsWhen(now.waits, view.title) : 'It goes on your board.'}</span>{failed}</p>
        <div>{keep}{now.into ? <button className="button main" onClick={() => onSession(now.into!)}>Go there</button> : now.waits && <button className="button quiet" disabled={busy} title="It begins from what is on main now" onClick={() => void press(() => cairvio.chatCard.start(view.id, now.id))}>Start it now</button>}</div>
      </li>
    );
  }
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
        {board && <small className="dim">{now.idea ? 'An idea for this game' : now.kind === 'bug' ? 'Something else to repair' : 'Something new'}</small>}
        <strong className="title">{agentSaid(now.title)}</strong>
        {now.blocks.map((b, i) => <Block key={i} b={b} at={i} session={view.id} card={now.id} given={given} onGive={setGiven} />)}
        {now.idea && <><p className="soft">{agentSaid(now.idea.why)}</p><Lives advised={now.idea.lives} now={lives} onPick={setLives} /></>}
        {failed}
        <span className="keep-or">
          <button className="button small" disabled={busy} onClick={() => void press(() => cairvio.chatCard.later(view.id, now.id).then(clear))}>{now.idea ? 'Not for this game' : 'Not now'}</button>
          {now.idea && <button className="button small" disabled={busy} title="Built apart, so your game stays as it is" onClick={() => void press(async () => { const to = await cairvio.chatCard.try(view.id, now.id); if (to) onSession(to); })}>{now.idea.tried ? 'Open the try-out' : 'Try it first'}</button>}
          <button className="button small main" disabled={busy || (!board && !any)} onClick={() => void press(() => (board ? cairvio.chatCard.board(view.id, now.id, now.idea && lives) : cairvio.chatCard.answer(view.id, now.id, given).then(clear)))}>{busy ? <span className="spin" /> : board && <Icon name="plus" size={14} />}{now.idea && lives === 'skill' ? 'Make the skill' : board ? 'Add to the board' : 'Send my answer'}</button>
        </span>
      </div>
    </li>
  );
}
