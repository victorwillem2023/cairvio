import { useMemo, useState } from 'react';
import { floorOf, type BoardFigure, type BoardGroup, type BoardLane, type ChangeFigure, type ChangePart, type Lane, type Mark } from '../shared/figures';
import { agentSaid } from '../shared/plain';
import type { ChatCard, SessionView } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';
import './figures.css';

const { cairvio } = window;
/** What isn't about now shows a few, and the rest after a press. */
const FEW = 3, FEW_FILES = 4, FEW_STILL = 10;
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
  return <>{b.goal && <p className="for-goal"><span className="soft">Your goal</span><strong>{b.goal}</strong></p>}<div className="fig-lanes">{b.lanes.map((l) => <LaneOf key={l.lane} l={l} view={view} onSession={onSession} />)}</div></>;
}

const MARKS: Record<Mark, string> = { changed: 'Changes', new: 'New', removed: 'Goes away' };
function PartOf({ p, on, onPick }: { p: ChangePart; on: boolean; onPick: () => void }) {
  const [all, setAll] = useState(false), folds = p.files.length > FEW_FILES + 1, files = all || !folds ? p.files : p.files.slice(0, FEW_FILES);
  return (
    <li className={on ? 'on' : ''}>
      <button className="part-name" aria-pressed={on} onClick={onPick}><strong>{p.name}</strong><span className="soft">{p.n === 1 ? '1 thing' : `${p.n} things`}</span></button>
      <ul>{files.map((f, i) => <li key={i}><span className={`fig-mark ${f.mark}`}>{MARKS[f.mark]}</span><span>{agentSaid(f.title)}</span></li>)}</ul>
      {folds && <button className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${p.files.length - FEW_FILES} more`}</button>}
      {(all || !folds) && p.n > p.files.length && <p className="dim">And {p.n - p.files.length} more</p>}
    </li>
  );
}

/** Every part of the app as a block. The ones that change stand in front. */
function Floor({ d, pick, onPick }: { d: ChangeFigure; pick: number | null; onPick: (at: number) => void }) {
  const { tiles, view, left } = useMemo(() => floorOf(d.parts.length, d.quiet), [d]);
  const words = `${d.parts.length} of ${d.parts.length + d.quiet} parts change`;
  return (
    <figure className="fig-floor">
      <svg viewBox={view.join(' ')} role="img" aria-label={`${words}: ${d.parts.map((p) => p.name).join(', ')}`} style={{ maxWidth: Math.max(180, view[2] * 1.6) }}>
        {tiles.map(({ x, y, at }) => {
          const part = d.parts[at], h = part ? 14 : 4;
          return (
            <g key={at} className={part ? (pick === null || pick === at ? 'fig-tile lit' : 'fig-tile dimmed') : 'fig-tile'} onClick={part && (() => onPick(at))}>
              <title>{part ? part.name : d.still[at - d.parts.length] ?? 'Stays as it is'}</title>
              <polygon className="top" points={`${x},${y - 10 - h} ${x + 20},${y - h} ${x},${y + 10 - h} ${x - 20},${y - h}`} />
              <polygon className="left" points={`${x - 20},${y - h} ${x},${y + 10 - h} ${x},${y + 10} ${x - 20},${y}`} />
              <polygon className="right" points={`${x + 20},${y - h} ${x},${y + 10 - h} ${x},${y + 10} ${x + 20},${y}`} />
            </g>
          );
        })}
      </svg>
      <figcaption><strong>{words}</strong><span className="soft">{d.quiet ? `The other ${d.quiet === 1 ? 'one stays' : `${d.quiet} stay`} as they are.${left ? ` ${left} of them aren’t drawn.` : ''}` : 'Every part of your app changes.'}</span></figcaption>
    </figure>
  );
}

function Change({ d }: { d: ChangeFigure }) {
  const [pick, setPick] = useState<number | null>(null), [still, setStill] = useState(false);
  const choose = (at: number) => setPick(pick === at ? null : at);
  return (
    <>
      {d.headline && <strong className="title">{agentSaid(d.headline)}</strong>}
      {d.fits && <p className="green fig-verdict"><Icon name="ok" size={15} /><span>{agentSaid(d.fits)}</span></p>}
      {d.watch && <p className="amber fig-verdict"><Icon name="alert" size={15} /><span>{agentSaid(d.watch)}</span></p>}
      <div className="fig-changes"><Floor d={d} pick={pick} onPick={choose} /><ul className="parts-of">{d.parts.map((p, i) => <PartOf key={p.name + i} p={p} on={pick === i} onPick={() => choose(i)} />)}</ul></div>
      {d.way.length > 0 && <div className="fig-way"><small className="soft">How it goes through your app</small><ol>{d.way.map((s, i) => <li key={i} className={s.changes ? 'lit' : ''}><strong>{s.name}</strong>{s.does && <small>{agentSaid(s.does)}</small>}</li>)}</ol></div>}
      {d.looks.length > 0 && <div className="looks-of"><h4>Worth checking</h4><ul>{d.looks.map((l, i) => <li key={i}><span className="amber">{l.what}</span><span>{agentSaid(l.says)}</span></li>)}</ul></div>}
      {d.still.length > 0 && <div className="still-of"><button className="more" aria-expanded={still} onClick={() => setStill(!still)}>{still ? 'Hide what stays as it is' : 'What stays as it is'}</button>{still && <Still names={d.still} n={d.quiet} />}</div>}
    </>
  );
}
function Still({ names, n }: { names: string[]; n: number }) {
  const [all, setAll] = useState(false), some = all ? names : names.slice(0, FEW_STILL), rest = n - some.length;
  return <p>{some.map((s, i) => <span key={i} className="tag">{s}</span>)}{rest > 0 && (all ? <span className="dim">and {rest} more</span> : <button className="more" onClick={() => setAll(true)}>and {rest} more</button>)}</p>;
}

/** A figure of a tool, under the answer it belongs to. There is nothing to answer on it. Once the person went on it takes one line. */
export function ShownCard({ view, now, onSession }: { view: SessionView; now: ChatCard; onSession: (id: string) => void }) {
  const [open, setOpen] = useState<boolean>(), shows = open ?? !!now.fresh, b = now.blocks[0];
  return (
    <li className="report chatcard fig">
      <button className="head" aria-expanded={shows} onClick={() => setOpen(!shows)}><span className="blue"><Icon name={b?.is === 'board' ? 'board' : 'fork'} /></span><span className="name">{now.title}</span><span className={shows ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {shows && <div className="blocks">{b?.is === 'board' ? <Board b={b.board} view={view} onSession={onSession} /> : b?.is === 'change' ? <Change d={b.change} /> : null}</div>}
    </li>
  );
}
