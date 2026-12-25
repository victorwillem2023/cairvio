import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CHANGED, isOlder, tallOf, type Cast as All, type Look, type Member, type Proposal } from '../shared/cast';
import { fixed } from '../shared/tale';
import type { Project } from '../shared/types';
import { Drawing, type CastProps, type Tab } from './CastDrawing';
import { CastGame } from './CastGame';
import { CastSheet } from './CastSheet';
import { CastThree } from './CastThree';
import { Icon } from './Icon';
import { said } from './Notes';
import { useKept } from './useKept';
import './tale.css';
import './cast.css';

const { cairvio } = window;
/** Only whoever opens it loads what draws in 3D. */
const CastMoves = lazy(() => import('./CastMoves'));
const TABS: [Tab, string][] = [['sheet', 'Sheet'], ['three', 'Three directions'], ['moves', 'Moves'], ['game', 'In the game']];
/** What an agent proposed. It took some of the person's plan, so it is still there when they come back. */
const proposed = new Map<string, Proposal[]>();

/** Somebody new can have a model in the game already, or a line in the story. */
const showsUp = (was: All, now: All) => { const of = (c: All) => JSON.stringify(c.people.map((m) => [m.key, m.file, m.from, m.story])); return of(was) !== of(now); };

/** How everybody in the game looks: side by side, and each on a sheet of their own. */
export function Cast({ project, onBack, onBoard, onDrawing }: { project: Project; onBack: () => void; onBoard: () => void; onDrawing: (id: string) => void }) {
  const { is: cast, why, setWhy, change, undo, flush, merge, waits } = useKept(project.path, 'cast', cairvio.cast, CHANGED, showsUp);
  const [key, setKey] = useState('');
  const [tab, setTab] = useState<Tab>('sheet');
  const [busy, setBusy] = useState('');
  const [, setCount] = useState(0);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  /** Asks an agent or the engine something. What the person changed is written first, because they read it from the project. */
  const ask = async <T,>(what: string, run: () => Promise<T>, done: (v: T) => void) => {
    setBusy(what); setWhy('');
    try { await flush(); if (waits()) return; const v = await run(); if (here.current) done(v); } catch (e) { if (here.current) setWhy(/reading|There (?:was|were) no/.test(said(e)) ? 'That didn’t work this time. You can try again.' : said(e)); } finally { if (here.current) setBusy(''); }
  };
  const m = cast?.people.find((x) => x.key === key), back = m ? () => setKey('') : onBack;
  const head = (more?: React.ReactNode) => <header className="top"><button className="tool" aria-label={m ? 'Back to everyone' : 'Back to the project'} onClick={back}><Icon name="back" /></button><h1>{m ? m.name : 'Characters'}</h1>{more}</header>;
  if (!cast) return <main className="main talepage">{head()}{why ? <p className="notice" role="alert">{why}</p> : <p className="thinking soft"><span className="spin" />Opening the characters</p>}</main>;
  const one = (how: (x: Member) => Member, tag?: string) => change((c) => ({ ...c, people: c.people.map((x) => (x.key === key ? how(x) : x)) }), tag);
  const open = (k: string, to: Tab = 'sheet') => { setKey(k); setTab(to); };
  const known = `${project.path} ${key}`;
  const props: CastProps | null = m ? {
    m, cast, project: project.path, busy, change: one, ask, onBoard, to: setTab,
    onCard: (way) => void ask('card', () => cairvio.cast.card(project.path, m.key, way).then((card) => merge((c) => ({ ...c, people: c.people.map((x) => (x.key === m.key ? { ...x, cards: { ...x.cards, [way]: card } } : x)) }))), () => undefined),
  } : null;
  return (
    <main className="main talepage castpage">
      {head(<>
        {m?.look && <div className="switch" role="group" aria-label="Show">{TABS.map(([v, label]) => <button key={v} aria-pressed={tab === v} onClick={() => setTab(v)}>{label}</button>)}</div>}
        {tab !== 'moves' && <span className="tale-do"><button className="button quiet" disabled={!undo} onClick={() => undo?.()}><Icon name="undo" size={14} />Undo</button></span>}</>)}
      {why && <p className="notice" role="alert">{why}</p>}
      {cast.odd?.map((t) => <p key={t} className="notice">{t}</p>)}
      {!props ? <Everyone cast={cast} onOpen={open} onAdd={(name) => { const k = fixed(name, cast.people.map((p) => p.key), 'someone'); change((c) => ({ ...c, people: [...c.people, { key: k, name, who: '', look: null, cards: {} }] })); open(k, 'three'); }} />
        : props.m.look && tab === 'game' ? <CastGame key={key} {...props} />
        : props.m.look && tab === 'moves' ? <Suspense fallback={<p className="thinking soft"><span className="spin" />Opening the movements</p>}><CastMoves key={key} {...props} onDrawing={onDrawing} /></Suspense>
        : props.m.look && tab === 'sheet' ? <CastSheet key={key} {...props} onRemove={props.m.story ? undefined : () => { setKey(''); change((c) => ({ ...c, people: c.people.filter((x) => x.key !== key) })); }} />
        : <CastThree key={key} {...props} three={proposed.get(known)} onThree={(t) => { if (t) proposed.set(known, t); else proposed.delete(known); setCount((n) => n + 1); }} />}
    </main>
  );
}

const WAYS_TO_SEE = [['colour', 'In colour'], ['shape', 'Only shapes'], ['small', 'Small']] as const;
function Everyone({ cast, onOpen, onAdd }: { cast: All; onOpen: (key: string, to?: Tab) => void; onAdd: (name: string) => void }) {
  const [how, setHow] = useState<(typeof WAYS_TO_SEE)[number][0]>('colour');
  const [name, setName] = useState('');
  const drawn = cast.people.filter((m): m is Member & { look: Look } => m.look !== null).sort((a, b) => a.look.height - b.look.height), bare = cast.people.filter((m) => !m.look);
  // everybody at the same measure, so that you see who is tall. One giant doesn't make the others too small to see
  const tallest = Math.max(1, ...drawn.map((m) => tallOf(m.look))), scale = (how === 'small' ? 64 : 300) / tallest;
  const add = <form className="t-add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onAdd(name.trim()); }}><input aria-label="Name of a new character" placeholder="Name of a new character" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /><button className="button main" disabled={!name.trim()}>Add</button></form>;
  if (!cast.people.length) return <div className="t-room bare"><section className="tale-empty"><h2>Who is in your game?</h2><p className="soft">Someone you play, a villager, a robot or a cat. Give the first one a name.</p>{add}</section></div>;
  return (
    <div className="scroll"><div className="c-all">
      {drawn.length > 0 && <section>
        <div className="btnrow"><div className="switch" role="group" aria-label="How to see them">{WAYS_TO_SEE.map(([v, label]) => <button key={v} aria-pressed={how === v} onClick={() => setHow(v)}>{label}</button>)}</div><span className="c-tag">Concept</span>
          <span className="soft">{how === 'shape' ? 'Can you still tell who is who?' : how === 'small' ? 'As if they stand far away. Who gets lost?' : 'Everyone at the same measure.'}</span></div>
        <ul className={`c-row ${how}`}>{drawn.map((m) => <li key={m.key}><button onClick={() => onOpen(m.key)}><Drawing look={m.look} scale={scale} shape={how === 'shape'} /><strong>{m.name}</strong><span className="soft">{m.look.height} cm</span><em className={isOlder(m) ? 'amber' : m.from ? 'c-in' : 'soft'}>{!m.file ? '\u00a0' : isOlder(m) ? 'Older in the game' : m.from ? 'In the game' : 'Model not compared'}</em></button></li>)}</ul>
      </section>}
      {bare.length > 0 && <section><h2>No look yet</h2><ul className="c-bare">{bare.map((m) => <li key={m.key}><button className="t-option" onClick={() => onOpen(m.key, 'three')}><strong>{m.name}</strong><span className="soft">{m.who || 'Nothing is written about them yet.'}</span></button></li>)}</ul></section>}
      <section><h2>Someone new</h2>{add}</section>
    </div></div>
  );
}
