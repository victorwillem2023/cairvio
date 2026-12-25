import { useState } from 'react';
import type { BoardFigure, BoardGroup, BoardLane, Lane } from '../shared/figures';
import { agentSaid } from '../shared/plain';
import type { ChatBlock, ChatCard, SessionView } from '../shared/types';
import { Change, Trouble } from './Changes';
import { Figure } from './Shot';
import { Icon, type IconName } from './Icon';
import { said } from './Studio';
import { Costs, Jobs, Stack, Views } from './Told';
import './figures.css';

const { cairvio } = window;
/** What isn't about now shows a few, and the rest after a press. */
const FEW = 3;
const LANES: Record<Lane, string> = { doing: 'Busy now', start: 'You can start now', waits: 'Waits for something', later: 'Later' };
const SIZES: Record<string, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

function Group({ g, view, onSession }: { g: BoardGroup; view: SessionView; onSession: (id: string) => void }) {
  const [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const go = async () => {
    setBusy(true); setWhy('');
    try {
      const alone = g.cards.length === 1 && /^\d+$/.test(g.cards[0]!.id) ? Number(g.cards[0]!.id) : 0, all = alone ? await cairvio.cards(view.project) : null, card = all?.ok ? all.cards.find((c) => c.number === alone) : undefined;
      onSession(await cairvio.begin(card ? { project: view.project, card } : { project: view.project, text: g.command! }));
    } catch (e) { setWhy(said(e)); setBusy(false); }
  };
  return (
    <div className="lane-group">
      <ul>{g.cards.map((c) => (
        <li key={c.id}>
          <span className="card-line"><strong>{c.title}</strong><small className="dim">{/^\d/.test(c.id) ? `#${c.id}` : c.id}</small>{c.size && <span className="tag">{SIZES[c.size] ?? c.size}</span>}{c.goal && <span className="tag goal">For your goal</span>}</span>
          {c.why && <small className="soft">{agentSaid(c.why)}</small>}
          {c.frees && <small className="soft">{c.frees === 1 ? 'One other card waits for this' : `${c.frees} other cards wait for this`}</small>}
        </li>
      ))}</ul>
      {g.command && <button className="button" disabled={busy} title="It opens in a chat of its own" onClick={() => void go()}>{busy && <span className="spin" />}{g.cards.length > 1 ? 'Start these together' : 'Start it'}</button>}
      {why && <p className="red" role="alert">{why}</p>}
    </div>
  );
}

function LaneOf({ l, view, onSession }: { l: BoardLane; view: SessionView; onSession: (id: string) => void }) {
  const [all, setAll] = useState(false), quiet = l.lane === 'waits' || l.lane === 'later';
  const there = l.groups.flatMap((g) => g.cards).length, folds = quiet && there > FEW + 1, groups = folds && !all ? l.groups.map((g) => ({ ...g, cards: g.cards.slice(0, FEW) })) : l.groups;
  if (!there && l.lane !== 'start') return null;
  return (
    <section className={`fig-lane fig-${l.lane}`} aria-label={LANES[l.lane]}>
      <h4>{LANES[l.lane]}<span className="dim">{l.n}</span></h4>
      {!there && <p className="soft">{agentSaid(l.sub)}</p>}
      {groups.map((g) => <Group key={g.cards[0]!.id} g={g} view={view} onSession={onSession} />)}
      {folds && <button className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${there - FEW} more`}</button>}
      {(all || !folds) && l.n > there && <p className="dim">{l.n - there} more are on What’s next</p>}
    </section>
  );
}

function Board({ b, view, onSession }: { b: BoardFigure; view: SessionView; onSession: (id: string) => void }) {
  return <>{b.goal && <p className="for-goal"><span className="soft">Your goal</span><strong>{b.goal}</strong></p>}<div className="fig-lanes">{b.lanes.map((l) => <LaneOf key={l.lane} l={l} view={view} onSession={onSession} />)}</div>{b.together.length > 0 && <div className="looks-of"><h4>These go well together</h4><ul className="lines-of">{b.together.map((t, i) => <li key={i}>{agentSaid(t)}</li>)}</ul></div>}</>;
}

const ICONS: Partial<Record<ChatBlock['is'], IconName>> = { board: 'board', change: 'fork', trouble: 'alert', views: 'talk', costs: 'scales', stack: 'docs', jobs: 'fork', picture: 'studio' };
function Drawing({ b, card, view, onSession }: { b: ChatBlock; card: string; view: SessionView; onSession: (id: string) => void }) {
  switch (b.is) {
    case 'board': return <Board b={b.board} view={view} onSession={onSession} />;
    case 'change': return <Change d={b.change} />;
    case 'trouble': return <Trouble d={b.trouble} />;
    case 'views': return <Views d={b.views} />;
    case 'costs': return <Costs d={b.costs} />;
    case 'stack': return <Stack d={b.stack} />;
    case 'jobs': return <Jobs d={b.jobs} />;
    case 'picture': return <Figure session={view.id} card={card} b={b} />;
    case 'text': return <p>{agentSaid(b.say)}</p>;
    case 'points': return <ul className="lines-of">{b.points.map((p, i) => <li key={i}>{agentSaid(p)}</li>)}</ul>;
    default: return null;
  }
}

/** A drawing under the answer it belongs to, with nothing to answer on it. Once the person went on it takes one line. */
export function ShownCard({ view, now, onSession }: { view: SessionView; now: ChatCard; onSession: (id: string) => void }) {
  // where the trouble is explains a plan, so it only opens after a press
  const main = now.blocks.find((b) => ICONS[b.is])?.is ?? 'board', [open, setOpen] = useState<boolean>(), shows = open ?? (!!now.fresh && main !== 'trouble');
  return (
    <li className="report chatcard fig">
      <button className="head" aria-expanded={shows} onClick={() => setOpen(!shows)}><span className={main === 'trouble' ? 'amber' : 'blue'}><Icon name={ICONS[main]!} /></span><span className="name">{agentSaid(now.title)}</span><span className={shows ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {shows && <div className="blocks">{now.blocks.map((b, i) => <Drawing key={i} b={b} card={now.id} view={view} onSession={onSession} />)}</div>}
    </li>
  );
}
