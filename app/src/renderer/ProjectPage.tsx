import { useEffect, useMemo, useRef, useState } from 'react';
import type { Linked, Project, SessionInfo, Start } from '../shared/types';
import { worthALook } from '../shared/drift';
import type { StepKey } from '../shared/path';
import { groupOf, layBoard, only, openCards } from './board';
import { Refused } from './FirstCommit';
import { useWhileHere } from './here';
import { remembered, sum, type Known } from './Cards';
import { CompassLines } from './Compass';
import { FitCard } from './Fitting';
import { HabitCard } from './Habits';
import { Small, Stage, useSeen } from './Hero';
import { Icon } from './Icon';
import { Panes } from './Panes';
import { PathSteps, useAct, usePath } from './Path';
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

/** Where a project opens the first time: how it looks now, one button to go on, and the last things that were made. */
export function ProjectPage({ project, start, places, linked, whole, sessions, onPlace, onOpen: opened, onDrawing }: Props) {
  const onOpen = useWhileHere(opened);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const { news, can } = useBehind(project, places);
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
  /** The step they pressed. Until then the one that the suggestion is about, or else the first that isn’t done. */
  const [step, setStep] = useState<StepKey | null>(null);
  const below = useRef<HTMLDivElement>(null), front = useRef<HTMLDivElement>(null);
  /** Goes up when a button sends them to a step, so it stands out for a moment, also when it was open already. */
  const [sent, setSent] = useState(0);
  const showStep = (to: StepKey) => { setStep(to); setSent((n) => n + 1); requestAnimationFrame(() => below.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); };
  const acts = useAct(walks ?? project.path, { onPlace, onOpen, onStep: showStep });
  const next = useMemo(() => {
    const { list, advice } = known;
    const board = list?.ok ? layBoard(list.cards, advice, sessions) : null;
    return goOn(sessions, list, board && group && !whole ? only(board, project.path) : board, start, path.next);
  }, [sessions, known, start, group, whole, project.path, path.next?.id, path.next?.print]);

  const run = async (begin: () => Promise<string>) => { setBusy(true); setWhy(''); try { onOpen(await begin()); } catch (e) { setWhy(said(e)); setBusy(false); } };
  const openApp = () => void run(() => cairvio.live.begin(project.path));
  const go = ({ session, card, first }: Next) => run(async () => {
    if (session) return session;
    if (first !== undefined) return cairvio.starting.build(start!.id, first);
    const part = card!.part;
    const home = !part || part.path === project.path ? project.path : (await cairvio.linked.open(project.path, part.repo, top)).path;
    return cairvio.begin({ project: home, card: card! });
  });

  const { all, there, now, setAt, lost } = useSeen(project.path, sessions, { start, cover: path.cover }), last = there.slice(0, LAST);
  const behind = MENUS.filter(([to]) => (BEHIND as readonly Where[]).includes(to) && places.includes(to));
  return (
    <main className="main landing">
      <header className="top">
        <h1>{project.name}</h1>
        {start?.done && <button className="button quiet" onClick={() => onPlace('start')}>How it began</button>}
        {can && <button className="button" disabled={busy} title="Open your app and change it while you look at it" onClick={openApp}><Icon name="app" size={14} />Open your app</button>}
      </header>
      <div className="scroll">
        <div className="column wide">
          <div ref={front} className={`front ${now ? 'pictured' : ''}`}>
            {now && <Stage key={now.key} seen={now} onGone={() => lost(now.key)} onOpen={() => ('drawing' in now ? onDrawing(now.drawing.id) : onOpen('by' in now ? now.by.session : now.session))} />}
            {now && now !== there[0] && <button className="button as-cover" onClick={() => path.putCover(now.key)}>Use as cover</button>}
            {!now && all && start && <p className="idea-words soft">{start.words}</p>}
            {next ? (
              <section className={`goon ${next.tone}`} aria-label="Go on">
                <div><p className="why">{next.tag}</p><h2>{next.title}</h2>{next.says && <p className="soft">{next.says}</p>}</div>
                {next.path && <button className="button quiet" title="It stays away until something changes" onClick={() => path.later(next.path!)}>Not now</button>}
                <button className="button main-one" disabled={busy || acts.busy} onClick={() => (next.path ? void acts.act(next.path.act) : void go(next))}>{(busy || acts.busy) && <span className="spin" />}{next.button}</button>
              </section>
            ) : !known.list ? <section className="goon plain"><p className="thinking soft"><span className="spin" />Looking for what comes next</p></section>
              : <section className="goon plain"><div><h2>What do you want to make?</h2><p className="soft">Say it below, or look at what’s next.</p></div>{places.includes('board') && <button className="button main-one" onClick={() => onPlace('board')}>What’s next</button>}</section>}
          </div>
          {why && <Refused why={why} project={project.path} onDone={openApp} />}
          {(acts.why || path.why) && <p className="notice" role="alert">{acts.why || path.why}</p>}
          <div ref={below}>{path.steps && <PathSteps key={walks} steps={path.steps} at={step ?? path.next?.step ?? path.steps.find((s) => !s.by)?.key ?? 'done'} onAt={setStep} onTick={path.tick} act={(a) => void acts.act(a)} busy={acts.busy} sent={sent} what={<CompassLines project={walks!} onSaved={path.again} write={sent} />} />}</div>
          <HabitCard project={project.path} />
          <FitCard project={project.path} />
          <Panes project={project.path} onSession={onOpen} />
          <section className="lately">
            <h2>Made so far{all && all.length > 0 && places.includes('collection') && <button className="link" onClick={() => onPlace('collection')}>See everything<Icon name="right" size={14} /></button>}</h2>
            <ul>
              {last.map((s) => <li key={s.key}><button className="tile" aria-pressed={s === now} onClick={() => { setAt(s.key); front.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }}><span className="face"><Small seen={s} onGone={() => lost(s.key)} /></span><span className="name">{s.name}</span></button></li>)}
              {path.send && <li><button className="tile" disabled={acts.busy} title="Show it in its folder" onClick={() => void acts.act({ show: true })}><span className="face sends"><Icon name="folder" size={26} /></span><span className="name">{path.send.name}<small>Ready to send, {size(path.send.size)}</small></span></button></li>}
              {all && last.length < LAST && <li><span className="lands">What you make next lands here</span></li>}
            </ul>
          </section>
          {behind.length > 0 && <nav className="further" aria-label="More of this project">{behind.map(([to, , label]) => <button key={to} onClick={() => onPlace(to)}>{label}{news[to] && <small className="amber">{news[to]}</small>}</button>)}</nav>}
        </div>
      </div>
    </main>
  );
}
