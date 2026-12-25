import { useEffect, useMemo, useState } from 'react';
import type { Linked, Project, SessionInfo, Start } from '../shared/types';
import { worthALook } from '../shared/drift';
import { groupOf, layBoard, only } from './board';
import { Refused } from './FirstCommit';
import { useWhileHere } from './here';
import { remembered, sum, type Known } from './Cards';
import { Thumb } from './Collection';
import { MadeLine } from './Ways';
import { CompassCard } from './Compass';
import { FitCard } from './Fitting';
import { HabitCard } from './Habits';
import { Icon } from './Icon';
import { Panes } from './Panes';
import { fills, goOn, lookable, type Next, type Seen } from './landing';
import { MENUS, type Where } from './Sidebar';
import { ratio, said, Sheet } from './Studio';
import './landing.css';

const { cairvio } = window;
/** The pages behind the project. */
export const BEHIND = ['ideas', 'brand', 'architecture', 'docs', 'collection', 'goes', 'allow', 'scripts'] as const satisfies Where[];
/** So many of the last things stand under the big picture; the rest is one press away. */
const LAST = 5;

interface Props {
  project: Project;
  start?: Start | undefined;
  /** The pages that have something in them by now. */
  places: Where[];
  /** The project and its parts, null as long as they are looked up. */
  linked: Linked[] | null;
  whole: boolean;
  sessions: SessionInfo[];
  onPlace: (to: Where) => void;
  onOpen: (id: string) => void;
  onDrawing: (id: string) => void;
}

/** Where a project opens the first time: how it looks now, one button to go on, and the last things that were made. */
export function ProjectPage({ project, start, places, linked, whole, sessions, onPlace, onOpen: opened, onDrawing }: Props) {
  const [all, setAll] = useState<Seen[] | null>(null);
  const [at, setAt] = useState<string | null>(null);
  /** Pictures that aren’t saved anymore, so the next one takes their place. */
  const [gone, setGone] = useState<string[]>([]);
  const onOpen = useWhileHere(opened);
  const [can, setCan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  /** What asks for a look on the pages behind this one. */
  const [news, setNews] = useState<Partial<Record<Where, string>>>({});
  useEffect(() => {
    let here = true;
    void Promise.all([cairvio.made.list(project.path).catch(() => []), cairvio.studio.list(project.path).catch(() => [])]).then(([made, drawings]) => { if (here) setAll(lookable(made, drawings)); });
    cairvio.live.can(project.path).then((c) => { if (here) setCan(c.open); }, () => undefined);
    const learn = (to: Where, n: number, of: string) => { if (here && n) setNews((k) => ({ ...k, [to]: `${n} ${of}` })); };
    if (places.includes('docs')) cairvio.docs.list(project.path).then((l) => learn('docs', l.filter(worthALook).length, 'behind the code'), () => undefined);
    if (project.cairvio && places.includes('allow')) cairvio.allow.get(project.path).then(({ on, sources, loose }) => learn('allow', on ? sources.filter((s) => s.tone !== 'good').length + loose.length : 0, 'to look at'), () => undefined);
    return () => { here = false; };
    // read once for each visit
  }, [project.path]);

  const { group, top } = groupOf(project.path, linked, whole);
  const [known, setKnown] = useState<Known>(() => remembered(top));
  useEffect(() => {
    if (!linked) return;
    let here = true;
    setKnown(remembered(top));
    const learn = (more: Partial<Known>) => { if (here) setKnown((k) => ({ ...k, ...more })); };
    (group ? cairvio.linked.cards(project.path, top).then(sum) : cairvio.cards(project.path)).then((list) => learn({ list }), () => learn({ list: { ok: false, why: '' } }));
    if (project.cairvio) cairvio.advice(top).then((advice) => learn({ advice }), () => undefined);
    return () => { here = false; };
  }, [project.path, project.cairvio, !linked, group, top]);
  const next = useMemo(() => {
    const { list, advice } = known;
    const board = list?.ok ? layBoard(list.cards, advice, sessions) : null;
    return goOn(sessions, list, board && group && !whole ? only(board, project.path) : board, start);
  }, [sessions, known, start, group, whole, project.path]);

  const run = async (begin: () => Promise<string>) => { setBusy(true); setWhy(''); try { onOpen(await begin()); } catch (e) { setWhy(said(e)); setBusy(false); } };
  const openApp = () => void run(() => cairvio.live.begin(project.path));
  const go = ({ session, card, first }: Next) => run(async () => {
    if (session) return session;
    if (first !== undefined) return cairvio.starting.build(start!.id, first);
    const part = card!.part;
    const home = !part || part.path === project.path ? project.path : (await cairvio.linked.open(project.path, part.repo, top)).path;
    return cairvio.begin({ project: home, card: card! });
  });

  const there = all?.filter((s) => !gone.includes(s.key));
  const now = there?.find((s) => s.key === at) ?? there?.[0];
  const last = there?.slice(0, LAST) ?? [];
  const lost = (key: string) => setGone((g) => (g.includes(key) ? g : [...g, key]));
  const behind = MENUS.filter(([to]) => (BEHIND as readonly Where[]).includes(to) && places.includes(to));
  return (
    <main className="main landing">
      <header className="top">
        <h1>{project.name}{now && <span className="soft">{now.name}</span>}</h1>
        {start?.done && <button className="button quiet" onClick={() => onPlace('start')}>How it began</button>}
        {can && <button className="button" disabled={busy} title="Open your app and change it while you look at it" onClick={openApp}><Icon name="app" size={14} />Open your app</button>}
      </header>
      <div className="scroll">
        {now ? <Stage key={now.key} seen={now} onGone={() => lost(now.key)} onOpen={() => ('drawing' in now ? onDrawing(now.drawing.id) : onOpen(now.by.session))} /> : all ? <div className="hero bare">{start && <p>{start.words}</p>}</div> : <div className="hero" />}
        <div className="column wide">
          {next ? (
            <section className={`goon ${next.tone}`} aria-label="Go on">
              <div><p className="why">{next.tag}</p><h2>{next.title}</h2>{next.says && <p className="soft">{next.says}</p>}</div>
              <button className="button main-one" disabled={busy} onClick={() => void go(next)}>{busy && <span className="spin" />}{next.button}</button>
            </section>
          ) : !known.list ? <section className="goon plain"><p className="thinking soft"><span className="spin" />Looking for what comes next</p></section>
            : <section className="goon plain"><div><h2>What do you want to make?</h2><p className="soft">Say it below, or look at what’s next.</p></div>{places.includes('board') && <button className="button main-one" onClick={() => onPlace('board')}>What’s next</button>}</section>}
          {why && <Refused why={why} project={project.path} onDone={openApp} />}
          <MadeLine project={project.path} onSession={onOpen} />
          <CompassCard key={project.path} project={project.path} />
          <HabitCard project={project.path} />
          <FitCard project={project.path} />
          <Panes project={project.path} onSession={onOpen} />
          <section className="lately">
            <h2>Made so far{all && all.length > 0 && places.includes('collection') && <button className="link" onClick={() => onPlace('collection')}>See everything<Icon name="right" size={14} /></button>}</h2>
            <ul>
              {last.map((s) => <li key={s.key}><button className="tile" aria-pressed={s === now} onClick={() => setAt(s.key)}><span className="face"><Small seen={s} onGone={() => lost(s.key)} /></span><span className="name">{s.name}</span></button></li>)}
              {all && last.length < LAST && <li><span className="lands">What you make next lands here</span></li>}
            </ul>
          </section>
          {behind.length > 0 && <nav className="further" aria-label="More of this project">{behind.map(([to, , label]) => <button key={to} onClick={() => onPlace(to)}>{label}{news[to] && <small className="amber">{news[to]}</small>}</button>)}</nav>}
        </div>
      </div>
    </main>
  );
}

const newest = (s: Extract<Seen, { drawing: unknown }>) => s.drawing.rounds.findLast((r) => r.versions.length)!.versions[0]!;
function Small({ seen, onGone }: { seen: Seen; onGone: () => void }) {
  return 'drawing' in seen ? <Sheet d={seen.drawing} v={newest(seen)} /> : <Thumb by={seen.by} thing={seen.thing} onGone={onGone} />;
}

/** One thing big. It leads to where it was made. */
function Stage({ seen, onGone, onOpen }: { seen: Seen; onGone: () => void; onOpen: () => void }) {
  const [full, setFull] = useState(false);
  return (
    <button className={`hero ${full ? 'full' : ''}`} title={'drawing' in seen ? 'Open it in the Studio' : 'Open the session it was made in'} aria-label={`${seen.name}, big`} onClick={onOpen}>
      {'drawing' in seen ? <span className="drawn" style={{ aspectRatio: ratio(seen.drawing) }}><Sheet d={seen.drawing} v={newest(seen)} /></span>
        : <Thumb by={seen.by} thing={seen.thing} onGone={onGone} onLoad={(e) => setFull(fills(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))} />}
    </button>
  );
}
