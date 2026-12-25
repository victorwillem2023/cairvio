import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { few, findsOf, tieWords, type Content, type Find, type Thing } from '../shared/content';
import { areasOf, foundIn, kindsOn, knownOf, nowhereOf, sceneOf, shapesOf, strengthOf, type Kind, type Known, type Scene, type Shape } from '../shared/gamemap';
import { firstOf, type Pictures } from './gamegrounds';
import { GameCanvas, looksOf, type Look, type Mode } from './gamemapcanvas';
import { Icon } from './Icon';
import { said } from './Notes';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;
const SHAPES: Record<Shape, string> = { world: 'World', road: 'Road', web: 'Web' };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** So many of one list stand there at once; the rest is one press away. */
const ROWS = 12, FINDS = 4, FOUND = 60;

/** What the game is made of, in the shape of the game itself. It is read from the project each time, so nobody keeps it up to date. */
export function GameMap({ map, onStarted }: { map: PartMapNow; onStarted: (session: string) => void }) {
  const c = map.content;
  if (!c) return <p className="thinking soft hollow"><span className="spin" />Reading the files of your game</p>;
  if (!c.things.length && !c.world.places.length) return <div className="hollow soft gm-none"><p>There is nothing to put on the map yet.</p><p>It fills itself as soon as your game keeps its items, enemies or levels in files. Ask your agent to do that when you make the second one of something.</p>{c.odd.map((o) => <p key={o} className="amber">{o}</p>)}</div>;
  return <TheMap key={map.project} map={map} c={c} onStarted={onStarted} />;
}

/** What somebody chose to look at, by name: the numbers of things and places move when the files are read again. */
type Want = { kind: 'all' | 'strong' | 'quiet' } | { kind: 'area'; name: string } | { kind: 'some'; keys: string[] };
const keyOf = (t: Thing) => `${t.file}\n${t.key}`;
/** It opens where most happens. A game can hold more than one world. */
const firstIn = (c: Content): Want => { const a = areasOf(c)[0]; return a ? { kind: 'area', name: a.name } : { kind: 'all' }; };
/** The same choice in the game as it is now. What is gone shows everything. */
function modeOf(c: Content, s: Scene, w: Want): Mode {
  if (w.kind === 'strong') { const at = s.shape === 'world' ? strengthOf(c)?.at : undefined; return at ? { kind: 'strong', at } : { kind: 'all' }; }
  if (w.kind === 'area') { const a = s.shape === 'world' ? areasOf(c).find((x) => x.name === w.name) : undefined; return a ? { kind: 'area', places: new Set(a.places) } : { kind: 'all' }; }
  if (w.kind === 'some') { const ids = c.things.filter((t) => w.keys.includes(keyOf(t))).map((t) => t.id); return ids.length ? { kind: 'some', ids: new Set(ids) } : { kind: 'all' }; }
  return w.kind === 'quiet' && s.road?.quiet ? { kind: 'quiet' } : { kind: 'all' };
}

function TheMap({ map, c, onStarted }: { map: PartMapNow; c: Content; onStarted: (session: string) => void }) {
  const shapes = useMemo(() => shapesOf(c), [c]), [want, setWant] = useState<Shape | null>(null), shape = want && shapes.includes(want) ? want : shapes[0]!;
  const scene = useMemo(() => sceneOf(c, shape), [c, shape]), known = useMemo(() => knownOf(c, scene), [c, scene]), kinds = useMemo(() => kindsOn(c, scene), [c, scene]), looks = useMemo(() => looksOf(kinds), [kinds]);
  const [turned, setTurned] = useState<Record<string, boolean>>({}), [chosen, setChosen] = useState<Want>(() => firstIn(c)), [key, setKey] = useState(''), [find, setFind] = useState('');
  const mode = useMemo(() => modeOf(c, scene, chosen), [c, scene, chosen]);
  const hidden = useMemo(() => new Set(kinds.filter((k) => !(turned[k.name] ?? k.on)).map((k) => k.shelf)), [kinds, turned]);
  // the numbers move when the files are read again, and the name of a thing stays
  const picked = useMemo(() => c.things.find((t) => keyOf(t) === key) ?? null, [c, key]);
  const canvas = useRef<HTMLCanvasElement>(null), side = useRef<HTMLElement>(null), art = useRef<GameCanvas | null>(null), [, drawn] = useState(0);
  const pick = (t: Thing | null) => { setKey(t ? keyOf(t) : ''); requestAnimationFrame(() => (t ? side.current?.querySelector<HTMLElement>('.gm-back') : side.current)?.focus({ preventScroll: true })); if (t) { setFind(''); setChosen((m) => (m.kind === 'strong' || m.kind === 'area' ? m : { kind: 'all' })); side.current?.querySelector('.gm-in')?.scrollTo({ top: 0 }); } };
  const press = useRef(pick), things = useRef(c.things);
  press.current = pick; things.current = c.things;
  useEffect(() => {
    const free = () => { const r = side.current?.getBoundingClientRect(), all = canvas.current!.getBoundingClientRect(); return !r ? { left: 0, bottom: 0 } : r.width > all.width * 0.8 ? { left: 0, bottom: r.height } : { left: r.right - all.left, bottom: 0 }; };
    const a = new GameCanvas(canvas.current!, map.project!, free, { pick: (id) => press.current(id === null ? null : things.current[id] ?? null), pictures: () => drawn((n) => n + 1) });
    art.current = a;
    return () => { a.leave(); art.current = null; };
  }, [map.project]);
  useEffect(() => { art.current?.show({ content: c, scene, known, looks, hidden, mode, picked: picked?.id ?? null }); }, [c, scene, known, looks, hidden, mode, picked]);
  const to = (m: Want) => { setKey(''); setChosen(m); }, hits = foundIn(c, find, FOUND), show = { c, looks, pictures: art.current?.pictures, onPick: pick };
  return (
    <div className="gamemap" onKeyDown={(e) => { if (e.key === 'Escape' && picked) { e.stopPropagation(); pick(null); } }}>
      <canvas ref={canvas} role="img" aria-label="Your game as a map. The search beside it finds everything that is on it." />
      <aside ref={side} tabIndex={-1} aria-label="What is on the map">
        {shapes.length > 1 && <div className="gm-shapes" role="group" aria-label="Shape">{shapes.map((s) => <button key={s} aria-pressed={s === shape} onClick={() => { setWant(s); to(s === 'world' ? firstIn(c) : { kind: 'all' }); }}>{SHAPES[s]}</button>)}</div>}
        <label className="find"><Icon name="search" size={14} /><input type="search" value={find} placeholder="Find anything in your game" aria-label="Find anything in your game" onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) pick(hits[0]); }} /></label>
        <div className="gm-in">
          {find.trim() ? <Rows {...show} rows={hits.map((t) => [t, c.shelves[t.shelf]!.name])} none="Nothing has that name." most={hits.length >= FOUND} />
            : picked ? <Picked {...show} t={picked} scene={scene} known={known} onBack={() => pick(null)} />
            : <Home map={map} c={c} scene={scene} known={known} kinds={kinds} looks={looks} hidden={hidden} mode={mode} onMode={to} onKind={(k) => setTurned({ ...turned, [k.name]: hidden.has(k.shelf) })} onPick={pick} onStarted={onStarted} />}
        </div>
      </aside>
      <div className="pzoom" role="group" aria-label="Closer or further"><button aria-label="Further away" onClick={() => art.current?.zoom(1 / 1.6)}>−</button><button onClick={() => art.current?.home()}>Show all</button><button aria-label="Closer" onClick={() => art.current?.zoom(1.6)}>+</button></div>
    </div>
  );
}

interface Shows { c: Content; looks: Map<number, Look>; pictures: Pictures | undefined; onPick: (t: Thing) => void }
export function Mark({ look }: { look?: Look }) {
  const m = look?.mark ?? 'dot', color = look?.color ?? '#8c96a1';
  return <svg className="gm-mark" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill={m === 'ring' ? 'none' : color} stroke={color}>{m === 'square' ? <rect x="2" y="2" width="8" height="8" /> : m === 'diamond' ? <path d="M6 1l5 5-5 5-5-5z" /> : m === 'triangle' ? <path d="M6 1.5l4.5 8h-9z" /> : <circle cx="6" cy="6" r="4" strokeWidth={m === 'ring' ? 1.6 : 1} />}</svg>;
}
function Face({ t, looks, pictures, size }: { t: Thing; looks: Map<number, Look>; pictures: Pictures | undefined; size: number }) {
  const p = pictures?.of(t.picture);
  if (!p) return <Mark look={looks.get(t.shelf)} />;
  const [w, h] = firstOf(p), by = size / Math.max(w, h);
  return <span className="gm-face" style={{ width: w * by, height: h * by, backgroundImage: `url(${p.src})`, backgroundSize: `${p.naturalWidth * by}px ${p.naturalHeight * by}px` }} />;
}
function Rows({ c: _, looks, pictures, onPick, rows, none, most }: Shows & { rows: [Thing, string][]; none?: string; /** There can be more than these. */ most?: boolean }) {
  const [all, setAll] = useState(false), here = all ? rows : rows.slice(0, ROWS);
  if (!rows.length) return none ? <p className="soft">{none}</p> : null;
  return <div className="gm-rows">{here.map(([t, says], i) => <button key={`${t.id} ${i}`} onClick={() => onPick(t)}><i><Face t={t} looks={looks} pictures={pictures} size={28} /></i><span>{t.name}<small>{says}</small></span></button>)}{here.length < rows.length && <button className="link" onClick={() => setAll(true)}>{rows.length - here.length} more</button>}{most && here.length === rows.length && <p className="dim">There can be more. Type a longer name.</p>}</div>;
}

const levelsOf = (l: number[]) => { const a = Math.min(...l), b = Math.max(...l); return a === b ? `level ${a}` : `level ${a} to ${b}`; };
/** One thing: its own numbers, where it stands, and all it is tied to. */
function Picked({ t, scene, known: { tied, spots }, onBack, ...show }: Shows & { t: Thing; scene: Scene; known: Known; onBack: () => void }) {
  const { c } = show, at = useMemo(() => {
    const by = new Map<number, { n: number; all: number; levels: number[]; by?: number; loose: boolean }>();
    for (const s of c.world.stands) if (s.thing === t.id) { const had = by.get(s.place) ?? { n: 0, all: s.many ?? 0, levels: [], by: s.by, loose: Boolean(s.loose) }; had.n++; had.all = Math.max(had.all, had.n, s.many ?? 0); if (s.level !== undefined) had.levels.push(s.level); by.set(s.place, had); }
    return [...by];
  }, [c, t]);
  const groups = new Map<number, [Thing, string][]>(), seen = new Set<string>();
  for (const [l, out] of [[tied.out[t.id]!, false], [tied.in[t.id]!, true]] as const) for (const x of l) {
    const other = c.things[out ? x.from : x.to]!, says = cap(tieWords(x, out)) + (x.level !== undefined ? `, level ${x.level}` : '');
    if (other.id === t.id || seen.has(`${other.id} ${says}`)) continue;
    seen.add(`${other.id} ${says}`); groups.set(other.shelf, [...(groups.get(other.shelf) ?? []), [other, says]]);
  }
  return (
    <>
      <button className="link gm-back" onClick={onBack}>Back to the whole game</button>
      <div className="gm-head"><i><Face t={t} looks={show.looks} pictures={show.pictures} size={52} /></i><div><h2>{t.name}</h2><p className="soft">{c.shelves[t.shelf]!.name}</p></div></div>
      {t.nums.length > 0 && <dl>{t.nums.map(([k, v]) => [<dt key={k}>{cap(k)}</dt>, <dd key={`${k} v`}>{v}</dd>])}</dl>}
      {at.length > 0 && <section><h3>Where it stands<small>{at.length}</small></h3><dl>{at.slice(0, ROWS).map(([p, s]) => [<dt key={p}>{c.world.places[p]!.name}</dt>, <dd key={`${p} v`}>{s.levels.length ? levelsOf(s.levels) : s.by !== undefined ? `with ${c.things[s.by]!.name}` : s.loose ? 'somewhere in it' : s.all > 1 ? `${s.all} times` : ''}</dd>])}</dl>{at.length > ROWS && <p className="dim">And {at.length - ROWS} more places.</p>}</section>}
      {!spots.has(t.id) && <p className="soft">{scene.shape === 'world' ? (c.world.common.includes(t.id) ? 'Nearly every level names it, so it has no place of its own here.' : 'No level file names it. It can still come from your code.') : scene.shape === 'road' ? `Its file doesn’t say at which ${scene.road?.word} it comes.` : 'It isn’t on this map.'}</p>}
      {[...groups].map(([s, rows]) => <section key={s}><h3>{c.shelves[s]!.name}<small>{rows.length}</small></h3><Rows {...show} rows={rows} /></section>)}
      {!groups.size && <p className="soft">No other enemy, item or place in your files is tied to it.</p>}
      <p className="dim gm-file">{t.file}</p>
    </>
  );
}

/** What the shape is and where it comes from, in one sentence each. */
function wordsOf(c: Content, s: Scene, mode: Mode, by: string): [string, string] {
  if (mode.kind === 'strong') return ['How strong it gets, place by place', `The number is the ${by} in the middle of what stands there. Look for a jump between two neighbours: that is where somebody can get stuck.`];
  if (mode.kind === 'quiet' && s.road?.quiet) return ['Where nothing new comes', `Between ${s.road.word} ${s.road.quiet.from} and ${s.road.quiet.to}, no file opens anything new.`];
  if (mode.kind === 'some') return ['Picked out on the map', 'These stand out now. Press one to see what it is tied to.'];
  const { places, laid } = c.world;
  if (s.shape === 'world') return [places.length === 1 ? 'The place your game has so far' : `The ${places.length} places of your game`, `${places.some((p) => p.ground) ? 'The ground is drawn from your own level files, only darker.' : 'Each place is as big as its level file says.'} ${c.world.stands.length ? 'Everything stands where a level names it.' : 'Once your game keeps its enemies and items in files too, they appear here.'}${laid === 'doors' && places.length > 1 ? ` Your files don’t say how the places lie, so ${c.world.ways.length ? 'they lie by the doors between them' : 'they stand beside each other'}.` : ''}`];
  if (s.shape === 'road') return [`From ${s.road!.word} ${s.road!.from} to ${s.road!.to}`, `Everything lies at the ${s.road!.word} its file gives it.${s.road!.own ? ' The road has the shape of the one in your game.' : ' Your game has no road of its own, so this one is only a line to lay it along.'}`];
  return ['What is tied to what', `Each ring holds one sort of thing, and a line runs where a file names another one.${c.world.places.length ? '' : ' When your game gets levels, this becomes a map of its places.'}`];
}

interface HomeProps { map: PartMapNow; c: Content; scene: Scene; known: Known; kinds: Kind[]; looks: Map<number, Look>; hidden: Set<number>; mode: Mode; onMode: (m: Want) => void; onKind: (k: Kind) => void; onPick: (t: Thing) => void; onStarted: (session: string) => void }
function Home({ map, c, scene, known, kinds, looks, hidden, mode, onMode, onKind, onStarted }: HomeProps) {
  const strong = useMemo(() => (scene.shape === 'world' ? strengthOf(c) : null), [c, scene]), away = useMemo(() => (scene.shape === 'world' ? nowhereOf(c, new Set(kinds.filter((k) => k.on).map((k) => k.shelf))) : []), [c, scene, kinds]), areas = useMemo(() => (scene.shape === 'world' ? areasOf(c) : []), [c, scene]);
  const [title, says] = wordsOf(c, scene, mode, strong?.by ?? ''), quiet = scene.road?.quiet, beside = scene.shape === 'road' ? c.things.filter((t) => !known.spots.has(t.id) && kinds.some((k) => k.shelf === t.shelf)).length : 0;
  const [open, setOpen] = useState(-1);
  const button = (on: boolean, go: () => void, name: string, more: ReactNode, id: string | number = name) => <button key={id} aria-pressed={on} onClick={go}>{name}<span>{more}</span></button>;
  return (
    <>
      <div><h2>{title}</h2><p className="soft">{says}</p></div>
      {(strong || quiet || areas.length > 0 || mode.kind !== 'all') && <div className="gm-looks">
        {button(mode.kind === 'all', () => onMode({ kind: 'all' }), 'Everything', '')}
        {strong && button(mode.kind === 'strong', () => onMode({ kind: 'strong' }), 'How strong it gets', `${strong.at.size} places`)}
        {quiet && button(mode.kind === 'quiet', () => onMode({ kind: 'quiet' }), 'Where nothing new comes', `${quiet.from} to ${quiet.to}`)}
        {areas.map((a, i) => button(mode.kind === 'area' && mode.places.has(a.places[0]!), () => onMode({ kind: 'area', name: a.name }), a.name, `${a.places.length} places`, i))}
      </div>}
      {kinds.length > 0 && <section><h3>Sorts on the map</h3><div className="gm-kinds">{kinds.map((k) => <button key={k.shelf} aria-pressed={!hidden.has(k.shelf)} title={hidden.has(k.shelf) ? 'Show these' : 'Hide these'} onClick={() => onKind(k)}><Mark look={looks.get(k.shelf)} />{k.name}<span>{k.many}</span></button>)}</div>{beside > 0 && <p className="dim">{beside} more have no {scene.road!.word} in their files, so they aren’t on the road.</p>}</section>}
      {away.length > 0 && <section>{away.map(({ shelf, ids }, i) => <div key={shelf}><button className="gm-away" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{ids.length} of {c.shelves[shelf]!.many} in {c.shelves[shelf]!.name} stand in no level</button>{open === i && <p className="soft">{few(ids.map((id) => c.things[id]!.name))}. No level file names them. They can still come from your code, or from another thing that turns into them.</p>}</div>)}</section>}
      <Worth map={map} c={c} known={known} onSee={(ids) => onMode({ kind: 'some', keys: ids.map((id) => keyOf(c.things[id]!)) })} onStarted={onStarted} />
      {c.odd.map((o) => <p key={o} className="amber">{o}</p>)}
    </>
  );
}

/** What a script counted and somebody may want to look at. It never says that it is wrong. */
function Worth({ map, c, known, onSee, onStarted }: { map: PartMapNow; c: Content; known: Known; onSee: (ids: number[]) => void; onStarted: (session: string) => void }) {
  const [all, setAll] = useState(false), [why, setWhy] = useState(''), [busy, setBusy] = useState('');
  const finds = useMemo(() => findsOf(c, known.tied), [c, known]).filter((f) => map.kept.later[`find ${f.id}`] !== f.print);
  if (!finds.length) return null;
  const ask = async (f: Find) => {
    setBusy(f.id); setWhy('');
    const text = [`On the game map I saw this: ${f.title}. ${f.why}`, `The files are ${few([...new Set(f.of.map((id) => c.things[id]!.file))])}.`, 'Find out if that is meant so, and tell me what you would do. Change nothing until I say so.'].join('\n\n');
    try { onStarted(await cairvio.begin({ project: map.project!, title: f.title.slice(0, 80), text })); } catch (e) { setWhy(said(e)); setBusy(''); }
  };
  return (
    <section><h3>Worth a look<small>{finds.length}</small></h3>
      {(all ? finds : finds.slice(0, FINDS)).map((f) => <article key={f.id} className="gm-find"><strong>{f.title}</strong><p className="soft">{f.why}</p><div><button className="link" onClick={() => onSee(f.of)}>Show me</button><button className="link" disabled={Boolean(busy)} onClick={() => void ask(f)}>Let an agent look</button><button className="link" onClick={() => void map.keep({ later: { [`find ${f.id}`]: f.print } })}>It’s meant so</button></div></article>)}
      {!all && finds.length > FINDS && <button className="link" onClick={() => setAll(true)}>{finds.length - FINDS} more</button>}
      {why && <p className="red" role="alert">{why}</p>}
    </section>
  );
}
