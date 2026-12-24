import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CARD, check, END, endsAt, fixed, flat, MOODS, MOVED, nameWay, QUESTIONS, room, waysOf, type Direction, type Loose, type Person, type Placed, type Tale as All } from '../shared/tale';
import type { Project } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';
import { TaleBook } from './TaleBook';
import './tale.css';

const { cairvio } = window;
const TABS = [['board', 'Storyboard'], ['book', 'Story book'], ['read', 'Read it']] as const;
type View = (typeof TABS)[number][0];
/** What stands beside the storyboard. `go`: which choice of the scene the directions are for. */
type Beside = { what: 'scene' | 'new'; key: string } | { what: 'check' } | { what: 'three'; key: string; after: boolean; go?: number };
const REST = 700, STEPS = 60;
/** What couldn't be kept when the person left the page, with their own version of it. They get both when they come back. */
const unkept = new Map<string, { why: string; mine?: All }>();
/** The last saving of a page that was left. Whoever comes back waits for it, and doesn't read what stood there before. */
const leaving = new Map<string, Promise<void>>();

export const speaker = (people: Person[], key: string) => people.find((p) => p.key === key)?.name || key;
/** A scene as a picture: its drawing, or as long as it has none a plain one in the colours of its mood. */
function Face({ s }: { s: Placed }) {
  return s.pic ? <img src={s.pic} alt="" draggable={false} /> : <span className={`t-face mood${s.mood}`} aria-hidden="true"><i /></span>;
}
export function Lines({ say, people }: { say: Direction['say']; people: Person[] }) {
  return say.length > 0 && <div className="t-lines">{say.map((l, i) => <p key={i}>{l.who && <b>{l.as || speaker(people, l.who)}: </b>}{l.line}</p>)}</div>;
}

/**
 * Keeps the story on the screen and in the project the same. What the person types stands there at once and is written after a
 * short rest; what somebody else wrote meanwhile is never written over, but shown.
 */
function useTale(project: string) {
  const [tale, setTale] = useState<All | null>(null);
  const [why, setWhy] = useState('');
  const [undos, setUndos] = useState<All[]>([]);
  const now = useRef<All | null>(null), mark = useRef(''), dirty = useRef(false), saving = useRef<Promise<void> | null>(null), timer = useRef(0), people = useRef(0), here = useRef(true);
  const last = useRef({ at: 0, tag: '' });
  const show = (t: All) => { now.current = t; if (here.current) setTale(t); };
  /** Takes the story as it is in the project. */
  const take = useCallback((t: All) => { mark.current = t.mark; people.current = t.people.length; dirty.current = false; show(t); }, []);
  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current);
    if (saving.current) { await saving.current; return flush(); }
    if (!dirty.current || !now.current) return;
    dirty.current = false;
    const sent = now.current, folk = people.current;
    let failed = false;
    saving.current = cairvio.tale.save(project, { ...sent, mark: mark.current }).then((t) => {
      mark.current = t.mark;
      people.current = t.people.length;
      // someone new can turn out to speak in lines that stood there already
      if (folk !== t.people.length && !dirty.current) take(t);
      else if (now.current) { const { odd: _, ...is } = now.current; show({ ...is, ...(t.odd ? { odd: t.odd } : {}) }); }
    }, async (e: unknown) => {
      failed = true;
      const why = said(e), theirs = why === MOVED ? await cairvio.tale.get(project).catch(() => null) : null;
      // read only now: the person can have typed on, or left, while the story was read again
      const mine = now.current!;
      if (!here.current) unkept.set(project, { why, mine });
      setWhy(why);
      if (!theirs) { dirty.current = true; return; } // what was typed stays, and is tried again
      take(theirs);
      setUndos([mine]);
    }).catch((e: unknown) => setWhy(said(e))).finally(() => { saving.current = null; });
    await saving.current;
    if (dirty.current && !failed) await flush();
  }, [project, take]);
  /** `tag`: what is typed in. Typing on in the same place is one step back. */
  const change = useCallback((how: (t: All) => All, tag = '') => {
    const was = now.current;
    if (!was) return;
    const { fresh: _, ...next } = how(was), at = Date.now();
    if (!tag || tag !== last.current.tag || at - last.current.at > 4000) setUndos((u) => [...u, was].slice(-STEPS));
    last.current = { at, tag };
    setWhy('');
    dirty.current = true;
    show(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), REST);
  }, [flush]);
  /** Puts in what an agent or the board gave back. It is no step of the person, so Undo passes it over. */
  const merge = useCallback((how: (s: Placed) => Placed, write = true) => {
    const on = (t: All) => ({ ...t, scenes: t.scenes.map(how) });
    if (!now.current) return;
    show(on(now.current));
    setUndos((u) => u.map(on));
    if (write) { dirty.current = true; void flush(); }
  }, [flush]);
  const undo = () => { const to = undos.at(-1); if (!to) return; setUndos(undos.slice(0, -1)); last.current = { at: 0, tag: '' }; dirty.current = true; show(to); void flush(); };
  useEffect(() => {
    here.current = true;
    const ready = () => (leaving.get(project) ?? Promise.resolve()).then(() => cairvio.tale.get(project));
    const look = () => { if (dirty.current || saving.current) return; void ready().then((t) => { if (!dirty.current && !saving.current && t.mark !== mark.current) { setUndos([]); take(t); } }, (e) => { if (here.current) setWhy(said(e)); }); };
    void ready().then((t) => {
      if (!here.current) return;
      if (!dirty.current && !saving.current) take(t);
      const left = unkept.get(project);
      unkept.delete(project);
      if (!left) return;
      setWhy(left.why === MOVED ? MOVED : `The last time you left, not everything could be saved: ${left.why}${left.mine ? ' Undo puts yours back.' : ''}`);
      const { mine } = left;
      if (mine) setUndos((u) => [mine, ...u]);
    }).catch((e: unknown) => { if (here.current) setWhy(said(e)); });
    // the window closes: what was typed in the last moment still goes out
    const closing = () => { if (dirty.current && now.current) void cairvio.tale.save(project, { ...now.current, mark: mark.current }).catch(() => undefined); };
    window.addEventListener('pagehide', closing);
    // an agent or an editor can have changed the files meanwhile
    window.addEventListener('focus', look);
    return () => {
      here.current = false;
      window.removeEventListener('focus', look); window.removeEventListener('pagehide', closing); const last = flush().then(() => cairvio.tale.leave(project)).catch((e: unknown) => { if (!unkept.has(project)) unkept.set(project, { why: said(e) }); }).finally(() => { if (leaving.get(project) === last) leaving.delete(project); });
      leaving.set(project, last);
    };
  }, [project, flush, take]);
  return { tale, why, setWhy, change, undo: undos.length ? undo : null, flush, merge, waits: () => dirty.current };
}

/** What a reader sees of a scene. */
const tells = (s: Placed | undefined) => JSON.stringify([s?.key, s?.title, s?.text, s?.say, s?.go, s?.end]);

/** The story of a game: scenes on a storyboard, the people in it, and reading it like a player. */
export function Tale({ project, onBack, onBoard }: { project: Project; onBack: () => void; onBoard: () => void }) {
  const { tale, why, setWhy, change, undo, flush, merge, waits } = useTale(project.path);
  const [view, setView] = useState<View>('board');
  const [beside, setBeside] = useState<Beside | null>(null);
  const [curve, setCurve] = useState(false);
  const [asking, setAsking] = useState(true);
  const [way, setWay] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  /** What an agent found, with the scenes it read. What it said of a scene goes away once that one changed. */
  const [found, setFound] = useState<{ list: Loose[]; of: Placed[] } | null>(null);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const loose = useMemo(() => (tale ? check(tale.scenes, tale.people, tale.taken) : []), [tale]);
  /** Asks an agent something. The story is written first, because the agent reads it from the project. */
  const ask = async <T,>(what: string, run: () => Promise<T>, done: (v: T) => void) => {
    setBusy(what); setWhy('');
    try { await flush(); if (waits()) return; const v = await run(); if (here.current) done(v); } catch (e) { if (here.current) setWhy(/reading|There (?:was|were) no/.test(said(e)) ? 'That didn’t work this time. You can try again.' : said(e)); } finally { if (here.current) setBusy(''); }
  };
  const open = (key: string) => { setView('board'); setBeside({ what: 'scene', key }); };
  if (!tale) return <main className="main talepage"><header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Story</h1></header>{why ? <p className="notice" role="alert">{why}</p> : <p className="thinking soft"><span className="spin" />Opening the story</p>}</main>;
  const first = tale.fresh && asking;
  return (
    <main className="main talepage">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Story</h1>
        {!first && <div className="switch" role="group" aria-label="Show">{TABS.map(([v, label]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{label}</button>)}</div>}
        {!first && <span className="tale-do">
          <button className="button quiet" disabled={!undo} onClick={() => undo?.()}><Icon name="undo" size={14} />Undo</button>
          {view === 'board' && <>
            {tale.scenes.length > 1 && <button className="button" aria-pressed={curve} onClick={() => setCurve(!curve)}>Excitement</button>}
            <button className="button" onClick={() => setBeside({ what: 'new', key: '' })}>New scene</button>
            <button className="button" aria-pressed={beside?.what === 'check'} onClick={() => setBeside(beside?.what === 'check' ? null : { what: 'check' })}>Check the story{loose.length > 0 && <b className="t-many">{loose.length}</b>}</button>
          </>}
        </span>}
      </header>
      {why && <p className="notice" role="alert">{why}</p>}
      {tale.odd?.map((t) => <p key={t} className="notice">{t}</p>)}
      {first ? <Ask project={project} onDone={(told) => { setAsking(false); if (told.some(Boolean)) change((t) => ({ ...t, told })); }} />
        : view === 'book' ? <TaleBook tale={tale} change={change} />
        : view === 'read' ? <Read tale={tale} way={way} onWay={setWay} onOpen={open} onThree={(key) => { setView('board'); setBeside({ what: 'three', key, after: true }); }} />
        : <>
          {curve && <Curve scenes={tale.scenes} onOpen={open} />}
          <div className="t-work">
            <Board tale={tale} sel={beside && 'key' in beside ? beside.key : ''} loose={beside?.what === 'check' ? loose.map((l) => l.at) : []} change={change} onOpen={open} onFirst={(what) => setBeside(what === 'new' ? { what, key: '' } : { what, key: '', after: false })} />
            {beside && <Side key={JSON.stringify(beside)} {...{ tale, beside, setBeside, change, busy, loose, ask, onBoard }} found={found && { list: found.list.filter((l) => { const s = tale.scenes.find((x) => x.key === l.at); return s && tells(s) === tells(found.of.find((x) => x.key === l.at)); }), old: tale.scenes.map(tells).join() !== found.of.map(tells).join() }}
              onRead={() => { const of = tale.scenes; void ask('read', () => cairvio.tale.read(project.path), (list) => setFound({ list, of })); }}
              onDraw={(key) => void ask('draw', () => cairvio.tale.draw(project.path, key), (pic) => merge((s) => (s.key === key ? { ...s, pic } : s), false))}
              onCard={(key) => void ask('card', () => cairvio.tale.card(project.path, key).then((card) => merge((s) => (s.key === key ? { ...s, card } : s))), () => undefined)} project={project.path} />}
          </div>
        </>}
    </main>
  );
}

/** Three questions before the first scene. The answers stand in the story book, for the person and for the agent. */
function Ask({ project, onDone }: { project: Project; onDone: (told: string[]) => void }) {
  const [told, setTold] = useState<string[]>([]);
  const [own, setOwn] = useState('');
  const [q, ideas] = QUESTIONS[told.length]!;
  const answer = (t: string) => { const all = [...told, t.trim()]; setOwn(''); if (all.length < QUESTIONS.length) setTold(all); else onDone(all); };
  return (
    <div className="scroll"><section className="tale-ask" aria-live="polite">
      <span className="soft">The story of {project.name}, question {told.length + 1} of {QUESTIONS.length}</span><h2>{q}</h2>
      <div className="t-answers">{ideas.map((t) => <button key={t} className="t-option" onClick={() => answer(t)}>{t}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); if (own.trim()) answer(own); }}><input aria-label="Your own answer" placeholder="Or say it in your own words" maxLength={300} value={own} onChange={(e) => setOwn(e.target.value)} /><button className="button" disabled={!own.trim()}>Next</button></form>
      <div className="btnrow">{told.length > 0 && <button className="button quiet" onClick={() => setTold(told.slice(0, -1))}>Back</button>}<button className="button quiet" onClick={() => onDone(told)}>Skip to the storyboard</button></div>
    </section></div>
  );
}

/** How a line runs from one card to another. More than one from the same card start a little apart. */
function wire(a: Placed, b: Placed, i: number, n: number) {
  const { w, h } = CARD, off = n > 1 ? (i - (n - 1) / 2) * 34 : 0;
  if (b.x > a.x + w * .8) { const x1 = a.x + w, y1 = a.y + h / 2 + off, x2 = b.x - 5, y2 = b.y + h / 2, k = Math.max(40, (x2 - x1) / 2); return { d: `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }; }
  const up = b.y < a.y, x1 = a.x + w / 2 + off, y1 = up ? a.y : a.y + h, x2 = b.x + w / 2, y2 = up ? b.y + h + 5 : b.y - 5, k = (up ? -1 : 1) * Math.max(50, Math.abs(y2 - y1) / 2);
  return { d: `M${x1} ${y1}C${x1} ${y1 + k} ${x2} ${y2 - k} ${x2} ${y2}`, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
}
const LEAST = .3, MOST = 1.3, STEP: Record<string, [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };

function Board({ tale, sel, loose, change, onOpen, onFirst }: { tale: All; sel: string; loose: string[]; change: (how: (t: All) => All, tag?: string) => void; onOpen: (key: string) => void; onFirst: (what: 'new' | 'three') => void }) {
  const roomy = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  /** The card that is held now, and where it hangs. It counts once it is let go. */
  const [held, setHeld] = useState<{ key: string; x: number; y: number } | null>(null);
  const grip = useRef<{ x: number; y: number; from: { x: number; y: number }; moved: boolean } | null>(null);
  const scenes = tale.scenes.map((s) => (held?.key === s.key ? { ...s, x: held.x, y: held.y } : s)), by = new Map(scenes.map((s) => [s.key, s]));
  const wide = Math.max(0, ...scenes.map((s) => s.x)) + CARD.w + 60, high = Math.max(0, ...scenes.map((s) => s.y)) + CARD.h + 90;
  const whole = () => { const r = roomy.current; return r ? Math.max(LEAST, Math.min(1, r.clientWidth / wide, r.clientHeight / high)) : 1; };
  useEffect(() => { if (!zoom && scenes.length) setZoom(Math.max(.6, whole())); });
  const k = zoom || 1;
  useEffect(() => {
    const s = by.get(sel), r = roomy.current;
    if (!s || !r) return;
    const [left, top] = [s.x * k, s.y * k];
    if (left < r.scrollLeft || left + CARD.w * k > r.scrollLeft + r.clientWidth || top < r.scrollTop || top + CARD.h * k > r.scrollTop + r.clientHeight) r.scrollTo({ left: left - r.clientWidth / 2 + CARD.w * k / 2, top: top - 60 });
    // only when another card is chosen, never while the person moves one
  }, [sel]);
  const place = (key: string, x: number, y: number, tag = '') => change((t) => ({ ...t, scenes: t.scenes.map((s) => (s.key === key ? { ...s, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) } : s)) }), tag);
  const down = (e: PointerEvent<HTMLButtonElement>, s: Placed) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); grip.current = { x: e.clientX, y: e.clientY, from: s, moved: false }; };
  const move = (e: PointerEvent, s: Placed) => {
    const g = grip.current;
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    g.moved = true;
    setHeld({ key: s.key, x: Math.max(0, g.from.x + dx / k), y: Math.max(0, g.from.y + dy / k) });
  };
  const let_ = () => { if (grip.current?.moved && held) place(held.key, held.x, held.y); setHeld(null); };
  const keys = (e: KeyboardEvent, s: Placed) => { const by_ = STEP[e.key]; if (!by_) return; e.preventDefault(); place(s.key, s.x + by_[0], s.y + by_[1], `move ${s.key}`); };
  if (!scenes.length) return (
    <div className="t-room bare"><section className="tale-empty"><h2>How does it begin?</h2><p className="soft">One scene is enough to start with. The rest follows from there.</p>
      <div className="btnrow"><button className="button main" onClick={() => onFirst('three')}>Give me three directions</button><button className="button" onClick={() => onFirst('new')}>Write it myself</button></div></section></div>
  );
  const wires = scenes.flatMap((a) => { const to = a.go.filter((g) => by.has(g.to)); return to.map((g, i) => ({ ...wire(a, by.get(g.to)!, i, to.length), label: g.label, key: `${a.key} ${i}` })); });
  return (
    <div className="t-holds">
      <div className="t-room" ref={roomy}><div style={{ width: wide * k, height: high * k }}><div className="t-sheet" style={{ width: wide, height: high, transform: `scale(${k})` }}>
        <svg width={wide} height={high} aria-hidden="true"><defs><marker id="tale-end" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#9a9aa6" /></marker></defs>{wires.map((w) => <path key={w.key} d={w.d} className={w.label ? 'choice' : ''} markerEnd="url(#tale-end)" />)}</svg>
        {scenes.map((s) => (
          <button key={s.key} className={`t-scene ${loose.includes(s.key) ? 'loose' : ''} ${held?.key === s.key ? 'held' : ''}`} aria-pressed={sel === s.key} title="Drag it, or move it with the arrow keys" style={{ left: s.x, top: s.y }}
            onPointerDown={(e) => down(e, s)} onPointerMove={(e) => move(e, s)} onPointerUp={let_} onPointerCancel={() => { grip.current = null; setHeld(null); }} onKeyDown={(e) => keys(e, s)}
            onClick={() => { const moved = grip.current?.moved; grip.current = null; if (!moved) onOpen(s.key); }}>
            <Face s={s} />{(s.card || endsAt(s)) && <span className={`t-mark ${s.card ? 'green' : ''}`}>{s.card ? 'In What’s next' : 'Ending'}</span>}<span className="t-words"><strong>{s.title}</strong><em>{s.text || s.say[0]?.line}</em></span>
          </button>
        ))}
        {wires.map((w) => w.label && <span key={w.key} className="t-pill" style={{ left: w.x, top: w.y }}>{w.label}</span>)}
      </div></div></div>
      <div className="tale-zoom"><button aria-label="Smaller" onClick={() => setZoom(Math.max(LEAST, k - .15))}>−</button><button onClick={() => { setZoom(whole()); roomy.current?.scrollTo(0, 0); }}>See all</button><button aria-label="Bigger" onClick={() => setZoom(Math.min(MOST, k + .15))}>+</button></div>
    </div>
  );
}

/** How exciting each scene is, along one way through. */
function Curve({ scenes, onOpen }: { scenes: Placed[]; onOpen: (key: string) => void }) {
  const ways = useMemo(() => waysOf(scenes), [scenes]);
  const [at, setAt] = useState(0);
  const i = Math.min(at, ways.length - 1), way = ways[i];
  if (!way) return null;
  const x = (n: number) => (n + .5) / way.length * 100, y = (s: Placed) => 74 - s.mood * 12, same = new Set(way.map((s) => s.mood)).size > 1 ? flat(way) : 0;
  return (
    <section className="t-curve" aria-label="How exciting it is"><div className="btnrow"><select aria-label="Which way through" value={i} onChange={(e) => setAt(Number(e.target.value))}>{ways.map((w, n) => <option key={n} value={n}>{nameWay(w)}</option>)}</select>{same > 0 && <span className="soft">Three scenes in a row feel the same, up to “{way[same]!.title}”.</span>}</div>
      <div className="t-line"><svg viewBox="0 0 100 80" preserveAspectRatio="none" aria-hidden="true"><polyline points={way.map((s, n) => `${x(n)},${y(s)}`).join(' ')} fill="none" stroke="var(--amber)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
        {way.map((s, n) => { const label = `${s.title}: ${MOODS[s.mood]!.toLowerCase()}`; return <button key={s.key} style={{ left: `${x(n)}%`, top: y(s) }} title={label} aria-label={label} onClick={() => onOpen(s.key)} />; })}</div></section>
  );
}

interface SideProps {
  tale: All; project: string; beside: Beside; setBeside: (b: Beside | null) => void; change: (how: (t: All) => All, tag?: string) => void; busy: string; loose: Loose[]; found: { list: Loose[]; old: boolean } | null;
  ask: <T>(what: string, run: () => Promise<T>, done: (v: T) => void) => Promise<void>; onRead: () => void; onDraw: (key: string) => void; onCard: (key: string) => void; onBoard: () => void;
}
function Side(p: SideProps) {
  const { tale, beside, setBeside } = p, shut = <button className="tool" aria-label="Close" onClick={() => setBeside(null)}><Icon name="close" /></button>;
  if (beside.what === 'check') return <Checked {...p} shut={shut} />;
  if (beside.what === 'new') return <NewScene {...p} shut={shut} />;
  const s = tale.scenes.find((x) => x.key === beside.key);
  if (beside.what === 'three') return !beside.key || s ? <Three {...p} beside={beside} s={s} shut={shut} /> : null;
  return s ? <Scene {...p} s={s} shut={shut} /> : null;
}

/** A new scene gets its name first: the fixed one that the game uses is made from it, once. */
const added = (t: All, s: Partial<Placed> & { title: string }, from?: Placed): Placed => ({
  place: from?.place ?? '', hear: '', sound: '', under: '', text: '', say: [], go: [], end: false, mood: from?.mood ?? 2, ...s,
  key: fixed(s.title, [...t.taken, ...t.scenes.map((x) => x.key)]), ...room(from ? { x: from.x + 350, y: from.y } : { x: 30, y: 30 }, t.scenes),
});
function NewScene({ tale, change, setBeside, shut }: SideProps & { shut: React.ReactNode }) {
  const [title, setTitle] = useState('');
  return (
    <aside className="t-side"><header><h2>New scene</h2>{shut}</header>
      <form className="t-in" onSubmit={(e) => { e.preventDefault(); if (!title.trim()) return; const s = added(tale, { title: title.trim() }); change((t) => ({ ...t, scenes: [...t.scenes, s] })); setBeside({ what: 'scene', key: s.key }); }}>
        <label>What is it called?<input autoFocus maxLength={80} value={title} placeholder="The bell" onChange={(e) => setTitle(e.target.value)} /></label><div><button className="button main" disabled={!title.trim()}>Add it</button></div>
        <p className="soft">You can change the title later.</p></form></aside>
  );
}

const DROP: Partial<Record<Loose['kind'], string>> = { stop: 'Give me three directions', open: 'Give me three directions', stranger: 'Put them in the story book', tags: 'Take that line away' };
function Checked({ tale, loose, found, busy, change, setBeside, onRead, shut }: SideProps & { shut: React.ReactNode }) {
  const ways = waysOf(tale.scenes), ends = tale.scenes.filter((s) => endsAt(s) && ways.some((w) => w.includes(s))).length, count = `${ways.length}${ways.length === 200 ? ' or more' : ''} ${ways.length === 1 ? 'way' : 'ways'} through, ${ends} ${ends === 1 ? 'ending' : 'endings'}`;
  const own = tale.scenes.filter((s) => s.own).length;
  const repair = (l: Loose) => {
    if (l.kind === 'stop') setBeside({ what: 'three', key: l.at, after: true });
    else if (l.kind === 'open') setBeside({ what: 'three', key: l.at, after: true, go: tale.scenes.find((s) => s.key === l.at)!.go.findIndex((g) => g.to !== END && !tale.scenes.some((s) => s.key === g.to)) });
    else if (l.kind === 'stranger') { const as = tale.scenes.flatMap((s) => s.say).find((x) => x.who === l.who && x.as)?.as; change((t) => ({ ...t, people: [...t.people, { key: l.who!, name: as ?? l.who!, who: '', talk: '', like: '' }] })); }
    else change((t) => ({ ...t, scenes: t.scenes.map(({ tags, ...s }) => (s.key === l.at || !tags ? s : { ...s, tags })) }));
  };
  const row = (l: Loose, i: number) => <li key={`${l.kind} ${i}`}><strong>{l.title}</strong><span className="soft">{l.text}</span><div className="btnrow">{DROP[l.kind] && !tale.scenes.some((s) => s.key === l.at && s.own) && <button className="button small" onClick={() => repair(l)}>{DROP[l.kind]}</button>}<button className="button small quiet" onClick={() => setBeside({ what: 'scene', key: l.at })}>Open the scene</button></div></li>;
  return (
    <aside className="t-side"><header><h2>Check the story</h2>{shut}</header><div className="t-in">
      {!tale.scenes.length ? <p className="soft">There is no scene yet.</p> : loose.length ? <p className="soft">{count}. {loose.length === 1 ? 'One thing is' : `${loose.length} things are`} loose.</p> : <div className="t-fine"><strong>Every line leads somewhere</strong><span className="soft">{count}.</span></div>}
      <ul className="t-looses">{loose.map(row)}</ul>
      {own > 0 && <p className="soft">{own === 1 ? 'One scene was' : `${own} scenes were`} written by hand with more in it than the storyboard can show. Cairvio looks at where {own === 1 ? 'it leads' : 'they lead'}, and no further.</p>}
      {tale.scenes.length > 1 && <section className="t-deeper"><h3>What only a reader sees</h3>
        {found && (found.list.length > 0 ? <ul className="t-looses">{found.list.map(row)}</ul> : <p className="soft">{found.old ? 'What the agent found is dealt with.' : 'The agent read all of it and found nothing loose.'}</p>)}
        {!found && <p className="soft">An agent reads every way through and looks for threads that never come back, and for people who know something too early or talk like somebody else.</p>}
        {(!found || found.old) && <><div><button className="button" disabled={busy !== ''} onClick={onRead}>{busy === 'read' && <span className="spin" />}{busy === 'read' ? 'Reading your story' : found ? 'Have it read again' : 'Have it read'}</button></div><p className="soft">Takes a few minutes and some of your plan.</p></>}
      </section>}
    </div></aside>
  );
}

const TOLD = '', HIDDEN = '?';
function Scene({ tale, s, change, setBeside, busy, onDraw, onCard, onBoard, shut }: SideProps & { s: Placed; shut: React.ReactNode }) {
  const put = (how: Partial<Placed>, tag = '') => change((t) => ({ ...t, scenes: t.scenes.map((x) => (x.key === s.key ? { ...x, ...how } : x)) }), tag && `${s.key} ${tag}`);
  const word = (f: 'title' | 'text' | 'place' | 'hear') => ({ value: s[f], onChange: (e: { target: { value: string } }) => put({ [f]: e.target.value }, f) });
  const line = (i: number, how: Partial<Placed['say'][number]>, tag = '') => put({ say: s.say.map((l, n) => { if (n !== i) return l; const { as, ...x } = { ...l, ...how }; return { ...x, ...(as === undefined ? {} : { as }) }; }) }, tag);
  const go = (i: number, how: Partial<Placed['go'][number]>, tag = '') => put({ go: s.go.map((g, n) => (n === i ? { ...g, ...how } : g)) }, tag);
  const strangers = [...new Set(s.say.map((l) => l.who))].filter((k) => k && !tale.people.some((p) => p.key === k));
  const people = [...tale.people.map((p) => p.key), ...strangers];
  const drop = () => { setBeside(null); change((t) => ({ ...t, scenes: t.scenes.filter((x) => x.key !== s.key).map((x) => ({ ...x, go: x.own ? x.go : x.go.map((g) => (g.to === s.key ? { ...g, to: '' } : g)).filter((g) => g.to || g.label) })) })); };
  const first = tale.scenes[0]?.key === s.key, needed = tale.scenes.find((x) => x.own && x.go.some((g) => g.to === s.key));
  const foot = (
    <footer>{!s.own && <button className="button" disabled={busy !== ''} onClick={() => setBeside({ what: 'three', key: s.key, after: !s.end && !s.go.length })}>Three directions</button>}
      {s.card ? <button className="button" onClick={onBoard}>See it in What’s next</button> : <button className="button main" disabled={busy !== ''} onClick={() => onCard(s.key)}>{busy === 'card' && <span className="spin" />}Add to What’s next</button>}</footer>
  );
  const top = <div className="t-pic"><Face s={s} /><button className="button small" disabled={busy !== ''} title="An agent draws a simple picture of this scene" onClick={() => onDraw(s.key)}>{busy === 'draw' && <span className="spin" />}{busy === 'draw' ? 'Drawing it' : s.pic ? 'Draw it again' : 'Draw it'}</button></div>;
  if (s.own) return (
    <aside className="t-side"><header><h2>{s.title}</h2>{shut}</header><div className="t-in">{top}
      <p className="notice calm">This scene was written by hand, with more in it than fits in these boxes. Change it in story/story.ink, or ask your agent.</p>
      {s.place && <p><span className="soft">Place: </span>{s.place}</p>}{s.text && <p className="t-raw">{s.text}</p>}<Lines say={s.say} people={tale.people} /></div>{foot}</aside>
  );
  return (
    <aside className="t-side"><header><h2>Scene</h2>{shut}</header><div className="t-in">{top}
      <label>Title<input maxLength={80} {...word('title')} /></label><label>What happens<textarea rows={3} maxLength={6000} {...word('text')} /></label><label>Place<input maxLength={120} {...word('place')} /></label><label>What you hear<input maxLength={200} placeholder="Nothing yet" {...word('hear')} /></label>
      <label><span>How exciting: {MOODS[s.mood]!.toLowerCase()}</span><input type="range" min={1} max={5} value={s.mood} onChange={(e) => put({ mood: Number(e.target.value) }, 'mood')} /></label>
      <fieldset><legend>What they say</legend>{s.say.map((l, i) => (
        <div key={i} className="t-says"><select aria-label="Who" value={l.who ? `${l.who}${l.as !== undefined ? HIDDEN : ''}` : TOLD} onChange={(e) => { const v = e.target.value, hidden = v.endsWith(HIDDEN); line(i, { who: hidden ? v.slice(0, -1) : v, as: hidden ? l.as ?? 'Someone' : undefined } as Partial<Placed['say'][number]>); }}>
          <option value={TOLD}>Nobody, it is told</option>{people.map((k) => <option key={k} value={k}>{speaker(tale.people, k)}</option>)}{people.map((k) => <option key={`${k}?`} value={`${k}${HIDDEN}`}>{speaker(tale.people, k)}, not known yet</option>)}</select>
          <button type="button" className="tool" aria-label="Remove this line" onClick={() => put({ say: s.say.filter((_, n) => n !== i) })}><Icon name="close" size={14} /></button>
          {l.as !== undefined && <input aria-label="What the player reads instead of the name" maxLength={80} value={l.as} onChange={(e) => line(i, { as: e.target.value }, `as${i}`)} />}
          <textarea aria-label="Line" rows={2} maxLength={2000} value={l.line} onChange={(e) => line(i, { line: e.target.value }, `line${i}`)} /></div>
      ))}<div><button type="button" className="button small quiet" onClick={() => put({ say: [...s.say, { who: s.say.at(-1)?.who ?? tale.people[0]?.key ?? TOLD, line: '' }] })}><Icon name="plus" size={14} />Add a line</button></div></fieldset>
      <fieldset><legend>What comes next</legend>{s.go.map((g, i) => (
        <div key={i} className="t-goes"><input aria-label="Choice" maxLength={200} value={g.label} placeholder={s.go.length > 1 ? 'What the player chooses' : 'No choice, it goes on'} onChange={(e) => go(i, { label: e.target.value }, `go${i}`)} />
          <button type="button" className="tool" aria-label="Remove this" onClick={() => put({ go: s.go.filter((_, n) => n !== i) })}><Icon name="close" size={14} /></button>
          <select aria-label="Goes to" value={g.to} onChange={(e) => go(i, { to: e.target.value })}><option value="">Nowhere yet</option><option value={END}>The story ends</option>{tale.scenes.filter((x) => x.key !== s.key).map((x) => <option key={x.key} value={x.key}>{x.title}</option>)}</select></div>
      ))}<div><button type="button" className="button small quiet" onClick={() => put({ go: [...s.go, { label: '', to: '' }], end: false })}><Icon name="plus" size={14} />{s.go.length ? 'Add a choice' : 'Add what comes next'}</button></div>
        {!s.go.length && <label className="t-tick"><input type="checkbox" checked={s.end} onChange={(e) => put({ end: e.target.checked })} />The story ends here</label>}</fieldset>
      <div className="btnrow">{!first && <button type="button" className="button small quiet" onClick={() => change((t) => ({ ...t, scenes: [t.scenes.find((x) => x.key === s.key)!, ...t.scenes.filter((x) => x.key !== s.key)] }))}>Begin the story here</button>}<button type="button" className="button small quiet" disabled={needed !== undefined} title={needed && `“${needed.title}” was written by hand and leads here, so this one stays`} onClick={drop}><Icon name="bin" size={14} />Remove this scene</button></div>
    </div>{foot}</aside>
  );
}

/** Three directions for a scene, or for what comes after it. The person takes one, mixes two, or writes on; nothing changes before that. */
function Three({ tale, project, beside, s, busy, ask, change, setBeside, shut }: SideProps & { beside: Extract<Beside, { what: 'three' }>; s: Placed | undefined; shut: React.ReactNode }) {
  const { key, after, go } = beside, choice = go === undefined ? '' : s?.go[go]?.label ?? '';
  const [three, setThree] = useState<Direction[] | null>(null);
  const [on, setOn] = useState<number[]>([]);
  const [wish, setWish] = useState('');
  const [mine, setMine] = useState<Direction | null>(null);
  const get = () => void ask('three', () => cairvio.tale.three(project, key, after, [choice && `The player chose “${choice}”.`, wish].filter(Boolean).join(' ')), (d) => { setThree(d); setOn([]); });
  const take = () => { if (on.length < 2) setMine(three![on[0]!]!); else void ask('mix', () => cairvio.tale.mix(project, key, after, on.map((i) => three![i]!)), setMine); };
  const use = (d: Direction) => {
    if (s && !after) { change((t) => ({ ...t, scenes: t.scenes.map((x) => (x.key === key ? { ...x, title: d.title, text: d.text, say: d.say } : x)) })); setBeside({ what: 'scene', key }); return; }
    const fresh = added(tale, { title: d.title, text: d.text, say: d.say }, s);
    change((t) => ({ ...t, scenes: [...t.scenes.map((x) => (x.key !== key || x.own ? x : { ...x, end: false, go: go !== undefined && x.go[go] ? x.go.map((g, i) => (i === go ? { ...g, to: fresh.key } : g)) : [...x.go, { label: '', to: fresh.key }] })), fresh] }));
    setBeside({ what: 'scene', key: fresh.key });
  };
  const title = !s ? 'How does it begin?' : choice ? `What happens after “${choice}”?` : after ? `What comes after “${s.title}”?` : `Three directions for “${s.title}”`;
  if (mine) return (
    <aside className="t-side"><header><h2>Make it yours</h2>{shut}</header><div className="t-in"><label>Title<input maxLength={80} value={mine.title} onChange={(e) => setMine({ ...mine, title: e.target.value })} /></label><label>What happens<textarea rows={4} maxLength={6000} value={mine.text} onChange={(e) => setMine({ ...mine, text: e.target.value })} /></label><Lines say={mine.say} people={tale.people} />{mine.say.length > 0 && <p className="soft">You can change the lines after you use it.</p>}</div>
      <footer><button className="button" onClick={() => setMine(null)}>Back</button><button className="button main" disabled={!mine.title.trim()} onClick={() => use(mine)}>Use this</button></footer></aside>
  );
  return (
    <aside className="t-side"><header><h2>{title}</h2>{shut}</header><div className="t-in">
      {three ? <><p className="soft">Pick one, or two to mix.</p>{three.map((d, i) => <button key={i} className="t-option" aria-pressed={on.includes(i)} onClick={() => setOn(on.includes(i) ? on.filter((n) => n !== i) : [...on, i].slice(-2))}><strong>{d.title}</strong><span>{d.text}</span><Lines say={d.say} people={tale.people} /><span className="t-feel">{d.feel}</span></button>)}</>
        : <><label>What should be in it?<textarea rows={3} maxLength={1000} value={wish} placeholder="You can leave this empty" onChange={(e) => setWish(e.target.value)} /></label><p className="soft">An agent reads your story book and the scenes before this one, and gives three different directions. That takes a minute or two and some of your plan.</p></>}
    </div><footer>
      {three ? <><button className="button" disabled={busy !== ''} onClick={get}>{busy === 'three' && <span className="spin" />}Three others</button><button className="button main" disabled={!on.length || busy !== ''} onClick={take}>{busy === 'mix' && <span className="spin" />}{on.length > 1 ? 'Mix these two' : 'Take this one'}</button></>
        : <button className="button main" disabled={busy !== ''} onClick={get}>{busy === 'three' && <span className="spin" />}{busy === 'three' ? 'Thinking of three' : 'Give me three directions'}</button>}
    </footer></aside>
  );
}

/** The story as a player gets it, one scene at a time, before anything of it is built. */
function Read({ tale, way, onWay, onOpen, onThree }: { tale: All; way: string[]; onWay: (way: string[]) => void; onOpen: (key: string) => void; onThree: (key: string) => void }) {
  const by = new Map(tale.scenes.map((s) => [s.key, s])), over = way.at(-1) === END, s = by.get(way.at(over ? -2 : -1) ?? '') ?? tale.scenes[0];
  const [met, setMet] = useState<string[]>([]);
  const been = way.length ? way : s ? [s.key] : [];
  const to = over ? [] : s?.go.filter((g) => g.to === END || by.has(g.to)) ?? [], ended = over || Boolean(s?.end && !to.length);
  useEffect(() => { if (ended) setMet((m) => (m.includes(s!.key) ? m : [...m, s!.key])); }, [ended, s?.key]);
  if (!s) return <div className="scroll"><p className="tale-empty soft">There is no scene to read yet.</p></div>;
  const ends = tale.scenes.filter(endsAt), found = ends.filter((x) => met.includes(x.key) || (ended && x.key === s.key)).length;
  return (
    <div className="scroll"><article className="t-reading" key={s.key}><Face s={s} /><h2>{s.title}</h2>{s.text && <p className="t-raw">{s.text}</p>}<Lines say={s.say} people={tale.people} />
      {s.own && <p className="soft">This scene has more in it, written by hand. Here you only see its words.</p>}
      {ended && <p className="soft">An ending. You found {found} of {ends.length}.</p>}{!ended && !to.length && <p className="amber">The story stops here, and this isn’t marked as an ending.</p>}
      <div className="t-picks">{to.map((g, i) => <button key={i} className={`button ${to.length === 1 ? 'main' : ''}`} onClick={() => onWay([...been, g.to])}>{g.label || 'Go on'}</button>)}{ended && <button className="button main" onClick={() => onWay([])}>Read it again</button>}{!ended && !to.length && !s.own && <button className="button main" onClick={() => onThree(s.key)}>Give me three directions</button>}</div>
      <div className="btnrow"><button className="button small quiet" disabled={been.length < 2} onClick={() => onWay(been.slice(0, -1))}>One step back</button><button className="button small quiet" onClick={() => onOpen(s.key)}>{s.own ? 'Look at this scene' : 'Change this scene'}</button></div>
    </article></div>
  );
}
