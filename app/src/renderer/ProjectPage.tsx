import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Linked, Project, SessionInfo, Start } from '../shared/types';
import { worthALook } from '../shared/drift';
import type { CodeFile } from '../shared/partcode';
import { NEEDS, VIEW_SAYS, type ViewKey } from '../shared/partmap';
import { groupOf, layBoard, only, openCards } from './board';
import { Refused } from './FirstCommit';
import { useWhileHere } from './here';
import { remembered, sum, type Known } from './Cards';
import { CompassLines } from './Compass';
import { Games } from './Exported';
import { GamePages } from './GamePages';
import { MadeLine } from './Ways';
import { FitCard } from './Fitting';
import { HabitCard } from './Habits';
import { Small, Stage, useSeen } from './Hero';
import { Icon } from './Icon';
import { Panes } from './Panes';
import { ideasOf, MapOffer, PartIdeas } from './PartIdeas';
import { PartMap, type Lies } from './PartMap';
import { JourneyView } from './PartJourney';
import { NextView } from './PartNext';
import { PartPage } from './PartPage';
import { TeamView } from './TeamView';
import { TogetherView } from './PartTogether';
import { AllDays, ByStage, NewPart, Thoughts, Views } from './PartViews';
import { GameMap } from './lazy';
import { toLines, useAct, usePath } from './Path';
import { useLooks } from './PartFace';
import { usePartMap } from './usePartMap';
import { goOn, type Next } from './landing';
import { MENUS, type Where } from './Sidebar';
import { said } from './Studio';
import './landing.css';

const { cairvio } = window;
/** The pages behind the project. */
export const BEHIND = ['ideas', 'brand', 'architecture', 'docs', 'collection', 'goes', 'allow', 'scripts'] as const satisfies Where[];
/** So many of the last things stand under the big picture; the rest is one press away. */
const LAST = 5;
const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${Math.round(bytes / 1e6)} MB`);

interface Props {
  /** To the ideas board, with this thrown in. */
  onThink: (say: string) => void;
  project: Project;
  start?: Start | undefined;
  /** The pages that have something in them by now. */
  places: Where[];
  /** The project and its parts, null as long as they are looked up. */
  linked: Linked[] | null;
  whole: boolean;
  sessions: SessionInfo[];
  onPlace: (to: Where) => void;
  /** To the plugins in Settings. */
  onPlugins: () => void;
  /** To this place on the map of the code. */
  onCode: (at: CodeFile) => void;
  onOpen: (id: string) => void;
  onDrawing: (id: string) => void;
}

/** What asks for a look on the pages behind this one, and whether the app opens from here. */
function useBehind(project: Project, places: Where[]) {
  const [can, setCan] = useState(false);
  const [news, setNews] = useState<Partial<Record<Where, string>>>({});
  useEffect(() => {
    let here = true;
    cairvio.live.can(project.path).then((c) => { if (here) setCan(c.open); }, () => undefined);
    const learn = (to: Where, n: number, of: string) => { if (here && n) setNews((k) => ({ ...k, [to]: `${n} ${of}` })); };
    if (places.includes('docs')) cairvio.docs.list(project.path).then((l) => learn('docs', l.filter(worthALook).length, 'behind the code'), () => undefined);
    if (project.cairvio && places.includes('allow')) cairvio.allow.get(project.path).then(({ on, sources, loose }) => learn('allow', on ? sources.filter((s) => s.tone !== 'good').length + loose.length : 0, 'to look at'), () => undefined);
    return () => { here = false; };
    // read once for each visit
  }, [project.path]);
  return { news, can };
}

/** Where each project was left, for as long as the program is open. */
interface At extends Lies { look: 'map' | 'team' | 'about' | ViewKey; open: string; /** What was just asked on the map: its answer opens there. */ mark?: string; /** Also what can wait stands in front. */ whole: boolean }
const lastAt = new Map<string, At>();
const START: At = { layer: '', on: '', look: 'map', open: '', whole: false };

/** What there is to go on with, and what its button does. */
function useNext({ project, start, places, linked, whole, sessions, onPlace }: Props, onOpen: (id: string) => void, onLines: () => void) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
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
  /** A part that its app plans for has no path of its own. */
  const walks = !group || whole || top === project.path ? top : undefined;
  const path = usePath(linked ? walks : undefined, places, known.list?.ok ? openCards(known.list.cards) : null);
  const acts = useAct(walks ?? project.path, { onPlace, onOpen, onLines });
  const next = useMemo(() => {
    const { list, advice } = known;
    const board = list?.ok ? layBoard(list.cards, advice, sessions) : null;
    return goOn(sessions, list, board && group && !whole ? only(board, project.path) : board, start, path.next);
  }, [sessions, known, start, group, whole, project.path, path.next?.id, path.next?.print]);
  const run = async (begin: () => Promise<string>) => { setBusy(true); setWhy(''); try { onOpen(await begin()); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const go = ({ session, card, first, path: s }: Next) => (s ? acts.act(s.act) : run(async () => {
    if (session) return session;
    if (first !== undefined) return cairvio.starting.build(start!.id, first);
    const part = card!.part;
    const home = !part || part.path === project.path ? project.path : (await cairvio.linked.open(project.path, part.repo, top)).path;
    return cairvio.begin({ project: home, card: card! });
  }));
  return { next, go, path, acts, walks, reads: !known.list, busy: busy || acts.busy, why, openApp: () => void run(() => cairvio.live.begin(project.path)) };
}
type NextNow = ReturnType<typeof useNext>;

/** Where a project opens: its parts on a map, and one tab with what the project is and what was made. Before the first part that tab is all there is. */
export function ProjectPage(props: Props) {
  const { project, start, linked, whole, sessions, onPlace, onOpen: opened } = props, onOpen = useWhileHere(opened);
  const { group, top } = groupOf(project.path, linked, whole), home = !linked ? undefined : !group || whole ? top : project.path;
  const map = usePartMap(home, sessions), any = map.pieces.length > 0, looks = useLooks(home, map.pieces);
  const [at, setIs] = useState<At>(() => { const was = lastAt.get(project.path) ?? START, about = toLines.wanted; toLines.wanted = false; return about ? { ...was, open: '', look: 'about' } : was; });
  const go = (to: Partial<At>) => setIs((was) => { const now = { ...was, ...to }; lastAt.set(project.path, now); return now; });
  const [sheet, setSheet] = useState<'new' | 'views' | ''>(''), [find, setFind] = useState(''), [sent, setSent] = useState(0);
  const lines = useRef<HTMLDivElement>(null), toTheLines = () => { go({ look: 'about', open: '' }); setSent((n) => n + 1); requestAnimationFrame(() => lines.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })); };
  const now = useNext(props, onOpen, toTheLines), { news, can } = useBehind(project, props.places);
  // a view that was turned off, or a part that is gone, leads back to the map
  const drawn = !any && map.kept.on.includes('systems'), look = !any ? (drawn && at.look === 'systems' ? 'systems' : 'about') : at.look === 'map' || at.look === 'team' || at.look === 'about' || map.kept.on.includes(at.look) ? at.look : 'map', open = any && map.looked.of.has(at.open) ? at.open : '';
  const lies = { layer: map.looked.of.has(at.layer) ? at.layer : '', on: map.looked.of.has(at.on) ? at.on : '' };
  const openPart = (key: string) => { setSheet(''); go({ open: key }); };
  const turn = (view: ViewKey, on: boolean) => { void map.keep({ on: on ? [...map.kept.on, view] : map.kept.on.filter((v) => v !== view) }); if (on) { go({ look: view, open: '' }); setSheet(''); } else map.tell(`“${VIEW_SAYS[view].name}” is hidden. Nothing in it is lost.`, () => void map.keep({ on: [...map.kept.on, view] })); };
  const ideas = ideasOf(map, { next: now.next, onNext: () => void now.go(now.next!), onNextLater: () => now.path.later(now.next!.path!), onNextDone: () => now.path.done(now.next!.path!), onPart: openPart, onTurn: (v) => turn(v, true) });
  const why = map.why || now.why || now.acts.why || now.path.why;
  return (
    <main className={`main landing ${any && look === 'map' && !open ? 'on-map' : ''}`}>
      <header className="top">
        {open && <button className="tool" aria-label="Back" onClick={() => go({ open: '' })}><Icon name="back" /></button>}
        <h1>{project.name}</h1>
        {(any || drawn) && !open && <div className="switch" role="group" aria-label="Show">{(any ? ['map', ...map.kept.on, 'team', 'about'] as const : ['about', 'systems'] as const).map((v) => <button key={v} aria-pressed={look === v} onClick={() => go({ look: v, mark: '' })}>{v === 'map' ? 'Map' : v === 'team' ? 'Team' : v === 'about' ? 'About' : VIEW_SAYS[v].name}</button>)}</div>}
        {any && !open && look !== 'about' && look !== 'team' && look !== 'systems' && map.pieces.length >= NEEDS.search && <label className="find"><Icon name="search" size={14} /><input type="search" value={find} placeholder="Search in everything" aria-label="Search in everything" onChange={(e) => setFind(e.target.value)} /></label>}
        <span className="grow" />
        {any && !open && <><button className="button quiet" onClick={() => setSheet(sheet === 'views' ? '' : 'views')}>Add a view</button><button className="button" onClick={() => setSheet(sheet === 'new' ? '' : 'new')}><Icon name="plus" size={14} />New part</button></>}
        {!any && start?.done && <button className="button quiet" onClick={() => onPlace('start')}>How it began</button>}
        {can && <button className="button" disabled={now.busy} aria-label="Open your app" title="Open your app and change it while you look at it" onClick={now.openApp}><Icon name="app" size={14} /><span className="long">Open your app</span></button>}
      </header>
      {why && (now.why ? <div className="over-all"><Refused why={now.why} project={project.path} onDone={now.openApp} /></div> : <p className="notice over-all" role="alert">{why}</p>)}
      {map.now && map.now.odd.length > 0 && <p className="notice over-all">{map.now.odd.slice(0, 3).join(' ')}{map.now.odd.length > 3 && ` And ${map.now.odd.length - 3} more.`}</p>}
      <div className="lookat">
        {!map.now && !map.why ? <p className="thinking soft hollow"><span className="spin" />Opening your project</p>
          : open ? <PartPage key={open} map={map} id={open} sessions={sessions} look={looks[open]} onOpen={openPart} onGone={() => go({ open: '' })} onCode={props.onCode} onSession={onOpen} onStarted={onOpen} onThink={props.onThink} />
          : look === 'map' ? <PartMap first={at.mark} onFirst={() => go({ mark: '' })} map={map} name={project.name} sessions={sessions} looks={looks} lies={lies} onLies={go} onOpen={openPart} onSession={onOpen} find={find} whole={at.whole} onWhole={(all) => go({ whole: all })}><PartIdeas map={map} ideas={ideas} busy={now.busy} /></PartMap>
          : look === 'team' ? <TeamView map={map} sessions={sessions} onSession={onOpen} onMark={(mark, part) => go({ look: 'map', layer: part ? map.looked.up(part).at(-1) ?? '' : '', on: '', mark })} />
          : look === 'systems' ? <Suspense fallback={null}><GameMap map={map} onStarted={onOpen} /></Suspense>
          : look === 'next' ? <NextView map={map} find={find} onOpen={openPart} /> : look === 'pairs' ? <TogetherView map={map} find={find} sessions={sessions} looks={looks} onOpen={openPart} onStarted={onOpen} /> : look === 'journey' ? <JourneyView key={home} map={map} find={find} sessions={sessions} looks={looks} onOpen={openPart} /> : look === 'stages' ? <ByStage map={map} find={find} onOpen={openPart} /> : look === 'days' ? <AllDays map={map} find={find} onOpen={openPart} />
          : <About {...props} onOpen={onOpen} now={now} news={news} can={can} sent={sent} lines={lines} first={!any && map.now ? <><MapOffer map={map} onTurn={() => turn('systems', true)} /><div className="firstpart"><NewPart map={map} within="" first onMade={() => go({ ...START })} /><Thoughts map={map} onKept={() => go({ ...START })} /></div></> : null} />}
        {any && look === 'map' && !open && <Thoughts only map={map} onKept={() => undefined} />}
        {sheet === 'new' && <div className="pm-sheet"><NewPart map={map} within={look === 'map' ? lies.layer : ''} onClose={() => setSheet('')} onMade={(key) => { setSheet(''); go({ look: 'map', on: key }); }} /></div>}
        {sheet === 'views' && <div className="pm-sheet"><Views on={map.kept.on} onTurn={turn} onClose={() => setSheet('')} onPlugins={props.onPlugins}><GamePages project={project} places={props.places} can={can} onPlace={onPlace} onOpen={onOpen} onPlugins={props.onPlugins} /></Views></div>}
        {map.told && <p className="pm-told" role="status">{map.told.text}{map.told.undo && <button className="link" onClick={map.told.undo}>Undo</button>}</p>}
      </div>
    </main>
  );
}

/** What the project is and how it looks now, with the last things that were made. `first`: the question that begins the map, as long as there is no part. */
function About({ project, start, places, sessions, onPlace, onOpen, onDrawing, onPlugins, can, now: { next, go, path, acts, walks, reads, busy }, news, sent, lines, first }: Props & { can: boolean; now: NextNow; news: Partial<Record<Where, string>>; sent: number; lines: RefObject<HTMLDivElement | null>; first: ReactNode }) {
  const front = useRef<HTMLDivElement>(null);
  const { all, there, now, setAt, lost } = useSeen(project.path, sessions, { start, cover: path.cover }), last = there.slice(0, LAST);
  const behind = MENUS.filter(([to]) => (BEHIND as readonly Where[]).includes(to) && places.includes(to));
  return (
      <div className="scroll">
        <div className="column wide">
          {first}
          <div ref={front} className={`front ${now ? 'pictured' : ''}`}>
            {now && <Stage key={now.key} seen={now} onGone={() => lost(now.key)} onOpen={() => ('drawing' in now ? onDrawing(now.drawing.id) : onOpen('by' in now ? now.by.session : now.session))} />}
            {now && now !== there[0] && <button className="button as-cover" onClick={() => path.putCover(now.key)}>Use as cover</button>}
            {!now && all && start && <p className="idea-words soft">{start.words}</p>}
            {next ? (
              <section className={`goon ${next.tone}`} aria-label="Go on">
                <div><p className="why">{next.tag}</p><h2>{next.title}</h2>{next.says && <p className="soft">{next.says}</p>}</div>
                {next.path?.done && <button className="button quiet" onClick={() => path.done(next.path!)}>{next.path.done}</button>}
                {next.path && <button className="button quiet" title="It stays away until something changes" onClick={() => path.later(next.path!)}>Not now</button>}
                <button className="button main-one" disabled={busy} onClick={() => void go(next)}>{busy && <span className="spin" />}{next.button}</button>
              </section>
            ) : reads ? <section className="goon plain"><p className="thinking soft"><span className="spin" />Looking for what comes next</p></section>
              : <section className="goon plain"><div><h2>What do you want to make?</h2><p className="soft">Say it below, or look at what’s next.</p></div>{places.includes('board') && <button className="button main-one" onClick={() => onPlace('board')}>What’s next</button>}</section>}
          </div>
          <MadeLine project={project.path} onSession={onOpen} />
          {walks && <div ref={lines} className="three-lines"><h2>What it is</h2><CompassLines project={walks} onSaved={path.again} write={sent} /></div>}
          <HabitCard project={project.path} />
          <FitCard project={project.path} />
          <Panes project={project.path} onSession={onOpen} />
          <GamePages folded={Boolean(first)} project={project} places={places} can={can} onPlace={onPlace} onOpen={onOpen} onPlugins={onPlugins} />
          <section className="lately">
            <h2>Made so far{all && all.length > 0 && places.includes('collection') && <button className="link" onClick={() => onPlace('collection')}>See everything<Icon name="right" size={14} /></button>}</h2>
            <ul>
              {last.map((s) => <li key={s.key}><button className="tile" aria-pressed={s === now} onClick={() => { setAt(s.key); front.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }}><span className="face"><Small seen={s} onGone={() => lost(s.key)} /></span><span className="name">{s.name}</span></button></li>)}
              {path.send && <li><button className="tile" disabled={acts.busy} title="Show it in its folder" onClick={() => void acts.act({ show: true })}><span className="face sends"><Icon name="folder" size={26} /></span><span className="name">{path.send.name}<small>Ready to send, {size(path.send.size)}</small></span></button></li>}
              {all && last.length < LAST && <li><span className="lands">What you make next lands here</span></li>}
            </ul>
            <Games project={project.path} but={path.send?.name} />
          </section>
          {behind.length > 0 && <nav className="further" aria-label="More of this project">{behind.map(([to, , label]) => <button key={to} onClick={() => onPlace(to)}>{label}{news[to] && <small className="amber">{news[to]}</small>}</button>)}</nav>}
        </div>
      </div>
  );
}
