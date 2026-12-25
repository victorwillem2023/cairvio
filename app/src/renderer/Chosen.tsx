import { useEffect, useMemo, useState } from 'react';
import { drawingOf, type Divided, type ShapeRow } from '../shared/divided';
import { agentSaid } from '../shared/plain';
import type { ChatCard } from '../shared/types';
import { Bothers, Weighed } from './Doubt';
import { Icon } from './Icon';
import { said } from './Studio';
import './chosen.css';

const { cairvio } = window;
/** So long each step stands, while it plays by itself. */
const PACE = 5200;
/** The doubts that are being weighed, by session and card: the person can go to another session meanwhile and come back. */
const weighing = new Map<string, Promise<unknown>>();

/** `lit`: what this step is about. `later`: what comes in with a later step. `hard`: where it gets in the way. */
function Shape({ name, rows, lit, later = [], hard = false }: { name: string; rows: ShapeRow[]; lit: string[]; later?: string[]; hard?: boolean }) {
  const { parts, ties, view } = useMemo(() => drawingOf(rows), [rows]);
  return (
    <svg className={hard ? 'shape-of hard' : 'shape-of'} viewBox={view.join(' ')} style={{ maxWidth: view[2] * 1.5 }} role="img" aria-label={`${name}: ${parts.map((p) => p.name).join(', ')}`}>
      {ties.map((t) => <polyline key={t} className="tie" points={t} />)}
      {parts.map((p) => (
        <g key={p.name} className={`${p.as}${later.includes(p.name) ? ' later' : lit.includes(p.name) ? ' lit' : ''}`}>
          {p.faces.map((f) => (f.side === 'line' ? <polyline key={f.side} className="line" points={f.points} /> : <polygon key={f.side} className={f.side} points={f.points} />))}
          <text x={p.label.x} y={p.label.y} textAnchor={p.label.end ? 'end' : undefined}>{agentSaid(p.name)}</text>
        </g>
      ))}
    </svg>
  );
}

/** The shape is built up from what the person wants, one wish at a time. Then where the other shapes get in the way. */
function Story({ d }: { d: Divided }) {
  const last = d.because.length, end = last + d.instead.length - 1;
  const [at, setAt] = useState(0);
  // who wants no movement sees the whole drawing at once
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [plays, setPlays] = useState(!still);
  useEffect(() => {
    if (!plays) return;
    const t = setTimeout(() => (at < end ? setAt(at + 1) : setPlays(false)), PACE);
    return () => clearTimeout(t);
  }, [plays, at, end]);
  const go = (n: number) => { setPlays(false); setAt(n); };
  const other = d.instead[at - last], now = d.because[at];
  const later = still ? [] : d.because.slice(at + 1).flatMap((b) => b.parts).filter((p) => !d.because.slice(0, at + 1).some((b) => b.parts.includes(p)));
  const mark = (on: boolean) => ({ className: on ? (plays ? 'beat on plays' : 'beat on') : 'beat', ...(on ? { 'aria-current': 'step' as const } : {}) });
  return (
    <div className="story-of">
      <div className="pic">
        {other ? <Shape key={other.name} name={other.name} rows={other.rows} lit={other.parts} hard /> : <Shape name={d.name} rows={d.rows} lit={now?.parts ?? []} later={later} />}
        <span className="shape-name">{agentSaid(other?.name ?? d.name)}</span>
      </div>
      <ol>
        {d.because.map((b, i) => <li key={b.want}><button {...mark(i === at)} onClick={() => go(i)}><small>{agentSaid(b.want)}</small><strong>{agentSaid(b.so)}</strong>{i === at && b.why && <span>{agentSaid(b.why)}</span>}</button></li>)}
        <li>
          <button {...mark(!!other)} onClick={() => go(last)}><small>Why not another shape?</small><strong>{d.instead.length > 1 ? 'Each one makes something harder' : 'It makes something harder'}</strong>{other && <span><b>{agentSaid(other.name)}.</b> {agentSaid(other.but)}</span>}</button>
          {other && d.instead.length > 1 && <div className="other-shapes" role="group" aria-label="Another shape">{d.instead.map((o, i) => <button key={o.name} aria-pressed={o === other} onClick={() => go(last + i)}>{agentSaid(o.name)}</button>)}</div>}
        </li>
      </ol>
    </div>
  );
}

/** The agent chose how the code is divided, because only a programmer can judge that. It shows why, and the person can always doubt it. */
export function ChosenCard({ session, now, d, busy: works }: { session: string; now: ChatCard; d: Divided; /** The agent is at work, so nothing can be told now. */ busy: boolean }) {
  const [open, setOpen] = useState<boolean>();
  const key = `${session} ${now.id}`;
  const [doubts, setDoubts] = useState(weighing.has(key) || Boolean(now.challenge && !now.challenge.kept));
  const [own, setOwn] = useState('');
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const run = async (what: () => Promise<unknown>) => { setBusy(true); setWhy(''); try { await what(); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const weigh = (words: string) => { const it = cairvio.chosen.challenge(session, now.id, words); weighing.set(key, it); void run(async () => { try { await it; setAgain(false); } finally { weighing.delete(key); } }); };
  useEffect(() => { const it = weighing.get(key); if (it) void run(() => it); }, [key]);
  // once the person went on it is known, and it only takes one line
  const shows = open ?? (!!now.fresh || doubts), c = again ? undefined : now.challenge;
  const words = now.blocks.flatMap((b) => (b.is === 'text' ? [b.say] : b.is === 'points' ? b.points : []));
  return (
    <li className="report chatcard chosen">
      <button className="head" aria-expanded={shows} onClick={() => setOpen(!shows)}><span className="blue"><Icon name="light" /></span><span className="name">{agentSaid(now.title)}</span><span className="soft cut">{agentSaid(d.name)}</span><span className={shows ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {shows && <div className="blocks">
        <Story d={d} />
        {words.map((w, i) => <p key={i}>{agentSaid(w)}</p>)}
        <div className="chosen-end">
          <p><strong>The agent chose this for you</strong><span className="soft">You don’t have to pick anything. When something bothers you, say so.</span></p>
          {now.challenge?.kept && !doubts && <span className="green"><Icon name="ok" size={14} />Challenged, and kept</span>}
          <button className="button" aria-expanded={doubts} onClick={() => { setDoubts(!doubts); setAgain(false); }}><Icon name="fork" size={14} />{doubts ? 'Leave it' : 'Challenge this'}</button>
          {!doubts && <button className="button" disabled={busy} onClick={() => void run(() => cairvio.chatCard.later(session, now.id))}>Got it</button>}
        </div>
        {doubts && (c ? <Weighed c={c} busy={busy || works} onKeep={() => void run(async () => { await cairvio.chosen.keep(session, now.id); setDoubts(false); })} onChange={(to) => { if (to.trim()) void run(() => cairvio.chosen.other(session, now.id, to)); }} onAgain={() => setAgain(true)} />
          : <Bothers own={own} onOwn={setOwn} busy={busy} onDoubt={(w) => { if (w.trim()) weigh(w); }} />)}
        {why && <p className="red" role="alert">{why}</p>}
      </div>}
    </li>
  );
}
