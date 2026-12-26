import { Suspense, useCallback, useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import type { CodeFile } from '../shared/partcode';
import type { Linked, Project, SessionInfo, SessionView, Start as Started, Binned } from '../shared/types';
import logo from './brand/logo.svg';
import { Allow } from './Allow';
import { Bin, Thrown, ThrowAway } from './Bin';
import { Closed, StopFirst, useDiscard } from './Closing';
import { Boundary } from './Boundary';
import { Cards } from './Cards';
import { Collection } from './Collection';
import { Find } from './Find';
import { Icon } from './Icon';
import { Nearby, Opening } from './Nearby';
import { Opened } from './Opened';
import { ProjectPage } from './ProjectPage';
import { Scripts } from './Scripts';
import { Session } from './Session';
import type { Page } from './settings/pages';
import { goesTo, placeNow } from './goes-to';
import { inSight } from './sight';
import { Slot } from './slots';
import { placesIn, Sidebar, type Where } from './Sidebar';
import { opensOn, wasOn } from './where';
import { Along, Say } from './Say';
import { QuickStart } from './First';
import { NewProject } from './NewProject';
import { pastStart } from '../shared/starting';
import { isLoose } from '../shared/storm';
import { isPlaying, isSettled } from '../shared/quick';
import { silent } from './twice';
import { Architecture, Balance, Brand, Cast, Docs, Goes, Ideas, Paint, Settings, Sounds, Start, Storm, Studio, Tale } from './lazy';
import { SignInOver } from './SignIn';
import { Voice } from './Voice';
import { placeNow as whoPlaceNow } from './who-where';
import { useExtOverlay } from './useExtOverlay';
import { useStartOffer } from './useStartOffer';

const { cairvio } = window;

/** The pages without a box of their own. Settings asks its own things. */
const SAYS: readonly Where[] = ['project', 'docs', 'architecture', 'collection', 'goes', 'allow', 'scripts', 'ideas', 'brand'];

const placeBefore = (): Where => { try { const at = sessionStorage.getItem('place') as Where | null; return at && at !== 'start' ? at : 'project'; } catch { return 'project'; } };

export function App() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  /** Pressing “What’s next” again reads the board again. */
  const [visit, setVisit] = useState(0);
  const [place, setPlace] = useState<Where>(placeBefore);
  const [settingsAt, setSettingsAt] = useState<Page>('general');
  // a live copy loads its page again after a change to the program, and comes back where the person was
  useEffect(() => { try { sessionStorage.setItem('place', place); } catch { /* then it opens on the project itself */ } }, [place]);
  /** Where the person was in each project, to come back to. */
  const last = useRef<Record<string, Where>>({});
  useEffect(() => { if (path) last.current = wasOn(last.current, path, place); }, [path, place]);
  /** The page to open the docs on. */
  const [page, setPage] = useState<string | null>(null), [spot, setSpot] = useState<CodeFile | null>(null), /** What the ideas board opens for. */ [think, setThink] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<SessionView | null>(null);

  const [begunHere, setStarts] = useState<Started[]>([]);
  const starts = useMemo(() => pastStart(begunHere, sessions), [begunHere, sessions]);
  /** A project that isn't made yet, `new` for one that has no first sentence yet, or the ideas board it can start from. */
  const [unmade, setUnmade] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([cairvio.projects(), cairvio.starting.list(), cairvio.sessions()]).then(([p, all, talks]) => {
      setStarts(all); setProjects(p); setPath(p[0]?.path ?? null);
      if (pastStart(all, talks).some((s) => s.path === p[0]?.path && !s.done)) setPlace('start');
      else if (p[0] && !p[0].cairvio) setPlace((now) => (now === 'project' ? 'board' : now));
    });
    const off = cairvio.starting.onChange(setStarts);
    return off;
  }, []);
  useEffect(() => {
    void cairvio.sessions().then(setSessions);
    return cairvio.onSessions(setSessions);
  }, []);

  useEffect(() => {
    setView(null);
    if (!openId) return;
    let here = true;
    const off = cairvio.onView((v) => { if (here && v.id === openId) setView(v); });
    const offText = cairvio.onLiveText(({ id, live }) => { if (here && id === openId) setView((v) => (v?.id === id ? { ...v, live } : v)); });
    // one that couldn't be opened just now is asked for again: pressing it once more changes nothing, so the page would stay empty
    const get = (after = 500) => { cairvio.open(openId).then((v) => { if (here) setView((now) => now ?? v); }, () => { if (here) setTimeout(() => { if (here) get(Math.min(after * 2, 10_000)); }, after); }); };
    get();
    return () => { here = false; off(); offText(); void cairvio.left(openId); };
  }, [openId]);

  /** The repos that belong with the open project, and that project itself. */
  const [linked, setLinked] = useState<Linked[]>([]);
  /** Goes to the project of a session. Behind it stands the page the person was on there; the parts of one project share theirs. */
  const arrive = useCallback((project: string, all = projects) => {
    setPath(project);
    if (project !== path && !linked.some((l) => l.path === project)) setPlace(opensOn(last.current, project, starts.some((s) => s.path === project && !s.done), all?.find((p) => p.path === project)?.cairvio));
  }, [path, linked, starts, projects]);
  const show = useCallback((id: string) => {
    const project = sessions.find((s) => s.id === id)?.project;
    // a session in an engine can be in a repo that was never opened here
    if (project && !projects?.some((p) => p.path === project)) void cairvio.projects().then((l) => { setProjects(l); arrive(project, l); });
    else if (project) arrive(project);
    if (project) setUnmade(null);
    setOpenId(id);
  }, [sessions, projects, arrive]);
  useEffect(() => cairvio.onShow(show), [show]);

  /** Opens a project where the person was in it. With `stay` it is the same project seen whole, on the page that is open. */
  const go = useCallback((to: string, all = projects, stay = to === path) => {
    setUnmade(null); setPath(to); setWhole(true); setOpenId(null);
    const starting = starts.some((s) => s.path === to && !s.done);
    setPlace((now) => (stay && !starting && now !== 'start' ? now : opensOn(last.current, to, starting, all?.find((p) => p.path === to)?.cairvio)));
  }, [starts, path, projects]);
  useExtOverlay(path, go);
  const [opening, setOpening] = useState(false);
  const addProject = useCallback(async (found?: string) => {
    const p = await cairvio.addProject(found);
    if (!p) return;
    setOpening(false);
    const all = await cairvio.projects();
    setProjects(all);
    go(p.path, all);
  }, [go]);
  // one that was brought here while the window for it was closed again
  useEffect(() => cairvio.everywhere.onDoing((d) => { if (!d) void cairvio.projects().then(setProjects); }), []);
  // one can also be made while the person looks at another project
  const paths = starts.flatMap((s) => s.path ?? []).join('\n');
  useEffect(() => { if (paths) void cairvio.projects().then(setProjects); }, [paths]);
  // the moment it is made it is a project like the others, still on its start
  const made = starts.find((s) => s.id === unmade)?.path;
  useEffect(() => { if (made) void cairvio.projects().then((p) => { setProjects(p); go(made, p); }); }, [made, go]);

  // a new version of an engine came in
  const legs = sessions.flatMap((s) => (s.legs ?? []).map((l) => l.state)).join(' ');
  /** The project whose repos were looked up last. */
  const [looked, setLooked] = useState<string | null>(null);
  /** The parts of other projects in the window, with the one they stand under. */
  const [under, setUnder] = useState<Record<string, string>>({});
  useEffect(() => { void cairvio.linked.groups().then(setUnder, () => undefined); }, [projects, visit]);
  /** The whole group on one board, or only the part that is open. */
  const [whole, setWhole] = useState(true);
  useEffect(() => {
    // the same repos stay in sight while they are read again, so the buttons under them don't jump away from the mouse
    setLinked((l) => (l.some((x) => x.path === path) ? l : []));
    if (!path) return;
    let here = true;
    cairvio.linked.list(path, from.current).then((l) => { if (here) { setLinked(l); setLooked(path); } }, () => { if (here) setLooked(path); });
    return () => { here = false; };
  }, [path, visit, legs]);
  /** The top of the group that is open. A part that two apps use stays in the one it was opened from. */
  const from = useRef<string>(undefined);
  useEffect(() => { from.current = linked.find((l) => l.root)?.path; }, [linked]);
  const openLinked = useCallback(async (repo: string) => {
    if (!path) return;
    const p = await cairvio.linked.open(path, repo, from.current);
    setProjects(await cairvio.projects());
    setPath(p.path);
    setWhole(false);
    setOpenId(null);
  }, [path]);

  /** The pages that plugins bring to this project. */
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => {
    let here = true;
    const look = () => { if (path) cairvio.pages.list(path).then((l) => { if (here) setPages(l); }, () => undefined); };
    setPages([]); look();
    const off = cairvio.pages.onChange(look);
    return () => { here = false; off(); };
  }, [path]);

  const switched = useCallback(() => { void cairvio.projects().then((l) => { setProjects(l); setVisit((n) => n + 1); }); }, []);

  /** The drawing the studio opens on. */
  const [drawn, setDrawn] = useState<string | null>(null);
  /** The session a drawing was opened from, to go back to. */
  const [drawnIn, setDrawnIn] = useState<string | null>(null);
  /** The session that comes back with its app open, as it was left. */
  const [withApp, setWithApp] = useState<string | null>(null);
  useEffect(() => { if (openId !== withApp) setWithApp(null); }, [openId, withApp]);
  /** The kind of drawing it starts with. */
  const [kind, setKind] = useState<string | null>(null);
  // the page and the drawing belong to the project they were opened in
  const [of, setOf] = useState(path);
  if (of !== path) { setOf(path); setPage(null); setDrawn(null); setKind(null); }
  const [finding, setFinding] = useState(false);
  const [asking, setAsking] = useState<'throw' | 'bin' | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!opening && !asking) setFinding((f) => !f); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [opening, asking]);

  const [bin, setBin] = useState<Binned[]>([]);
  useEffect(() => { void cairvio.bin.list().then(setBin); return cairvio.bin.onChange(setBin); }, []);
  /** The one that was just thrown away, for its Undo. */
  const [thrown, setThrown] = useState<string | null>(null);
  const threw = async (gone: string) => {
    const left = await cairvio.projects();
    setAsking(null); setThrown(gone); setProjects(left);
    if (left[0]) go(left[0].path, left); else { setPath(null); setOpenId(null); }
  };
  const putBack = async (to: string) => {
    await cairvio.bin.back(to);
    const [p, all] = await Promise.all([cairvio.projects(), cairvio.sessions()]);
    setAsking(null); setThrown(null); setProjects(p); setSessions(all);
    if (p.some((x) => x.path === to)) go(to, p);
  };
  const bins = <>
    {asking === 'bin' && <Bin all={bin} onBack={putBack} onClose={() => setAsking(null)} />}
    {thrown && !asking && bin.some((b) => b.path === thrown) && <Thrown key={thrown} one={bin.find((b) => b.path === thrown)!} onBack={putBack} onClose={() => setThrown(null)} />}
  </>;

  /** The session that is asked about before it closes, and the one that was closed last, for its Undo. */
  const [stopping, setStopping] = useState<string | null>(null);
  const [shut, setShut] = useState<string | null>(null);
  const close = async (id: string, sure = false) => {
    if (!await cairvio.shut(id, sure)) { setStopping(id); return; }
    setStopping(null); setOpenId((now) => (now === id ? null : now)); setShut(id);
  };
  const asked = sessions.find((s) => s.id === stopping), gone = sessions.find((s) => s.id === shut && s.closed);
  const discarding = useDiscard(sessions, setOpenId);

  const [ownWhy, setOwnWhy] = useState(''), [unsaved, setUnsaved] = useState('');
  useEffect(() => cairvio.onUnsaved(setUnsaved), []);
  // it belongs to the page it was pressed on
  useEffect(() => setOwnWhy(''), [openId]);
  // a button that didn't work never stays silent
  useEffect(() => {
    let pressed = 0;
    const press = () => { pressed = Date.now(); };
    const failed = (e: PromiseRejectionEvent) => { const why = silent(e.reason); if (why === null) return; e.preventDefault(); console.warn(e.reason); if (Date.now() - pressed < 30_000) setOwnWhy(why); };
    window.addEventListener('click', press, true); window.addEventListener('keydown', press, true); window.addEventListener('unhandledrejection', failed);
    return () => { window.removeEventListener('click', press, true); window.removeEventListener('keydown', press, true); window.removeEventListener('unhandledrejection', failed); };
  }, []);
  const top = linked.find((l) => l.root)?.path;
  const all = whole && path === top;
  const here = useMemo(() => sessions.filter((s) => s.project === path), [sessions, path]);
  useStartOffer((id) => { setOpenId(null); setUnmade(id); setPlace('start'); });

  if (!projects) return null;
  const begun = starts.find((s) => s.id === unmade);
  const project = unmade ? { path: '', name: begun?.name || 'New project', cairvio: false } : projects.find((p) => p.path === path);
  const waiting = starts.filter((s) => !s.path);
  if (!project) return <Welcome addProject={addProject} waiting={waiting[0]?.id} hasBin={bin.length > 0} onStart={(id) => setUnmade(id)} onBin={() => setAsking('bin')} bins={bins} />;
  const start = begun ?? starts.find((s) => s.path === project.path && project.path !== '');
  /** A project started here keeps the name it got; its folder only has a simple one. */
  const named = (p: Project): Project => ({ ...p, name: starts.find((s) => s.path && s.path === p.path)?.name || p.name });
  const open = start && !start.done ? start : undefined;
  // right after a switch these can still be the repos of the project before
  const family = !unmade && linked.some((l) => l.path === path) ? linked : [];
  const visitPlace = (p: Where) => { setOpenId(null); setPage(null); setSpot(null); setThink(''); setDrawn(null); setDrawnIn(null); setKind(null); setSettingsAt('general'); setPlace(p); setVisit((n) => n + 1); };
  const says = !openId && !unmade && SAYS.includes(place) && !(open && isPlaying(open));
  /** Opens a page of the docs of a project, also of a part that was never opened here. */
  const openPage = (at: string, p: string) => { const to = (all = projects) => { arrive(at, all); visitPlace('docs'); setOf(at); setPage(p); }; if (projects.some((x) => x.path === at)) to(); else void cairvio.projects().then((l) => { setProjects(l); to(l); }); };
  const toProject = () => visitPlace('project');
  const toPlugins = () => { visitPlace('settings'); setSettingsAt('plugins'); };
  const toSettings = (at: typeof settingsAt) => { visitPlace('settings'); setSettingsAt(at); };
  const goes = goesTo({ project, projects: projects.map(named), sessions, onSettings: toSettings, onSession: show, onProject: go });
  const toAgents = () => { visitPlace('settings'); setSettingsAt('agents'); };
  return (
    <div className="shell">
      <Sidebar pages={pages}
        projects={projects.map(named)} project={named(project)} unmade={waiting} start={open} onStart={(id) => { setOpenId(null); setUnmade(id ?? 'new'); setPlace('start'); }} linked={family} under={under} whole={all} onWhole={() => { if (top) go(top, undefined, true); }} onLinked={openLinked} sessions={sessions} openId={openId}
        onProject={go} onAdd={() => setOpening(true)} onThrow={() => setAsking('throw')} binned={bin.length} onBin={() => setAsking('bin')} onOpen={(id) => { if (id) show(id); else { // back from a session in one part, to the board of all of them
          if (whole && top && path !== top) go(top); setOpenId(null); setPlace('board'); setVisit((n) => n + 1); } }}
        onPage={openPage} onShut={(id) => void close(id)} onDiscard={discarding.discard} place={place} onPlace={visitPlace} onFind={() => setFinding(true)}
      />
      <Opened ready={sessions.length > 0} onTalk={show} />
      {!ownWhy && unsaved && <p className="notice over" role="alert"><span>Cairvio can’t save your list of projects and sessions. Another program, the folder protection of Windows or a full disk is in the way of this file: {unsaved}. Keep Cairvio open until that is over, or what is new in the list is lost.</span><button className="tool" aria-label="Close" onClick={() => setUnsaved('')}><Icon name="close" size={14} /></button></p>}
      {ownWhy && <p className="notice over" role="alert">{ownWhy}<button className="tool" aria-label="Close" onClick={() => setOwnWhy('')}><Icon name="close" size={14} /></button></p>}
      <SignInOver hide={!!openId} />
      <Voice at={whoPlaceNow(project.path, openId, place)} project={project} onPlace={visitPlace} here={placeNow({ openId, place, settingsAt, onPlace: visitPlace, onSettings: toSettings, onSession: show })} places={[...placesIn(project, open, pages), 'storm']} goes={goes} sessions={here} onSession={show} />
      {bins}
      {asked && <StopFirst s={asked} onYes={() => void close(asked.id, true)} onClose={() => setStopping(null)} />}
      {discarding.box}
      {gone && !asking && !thrown && <Closed key={gone.id} s={gone} onBack={() => { setShut(null); void cairvio.unshut(gone.id); }} onClose={() => setShut(null)} />}
      {asking === 'throw' && project.path && <ThrowAway project={named(project)} onDone={threw} onClose={() => setAsking(null)} />}
      {opening && <Opening onOpen={addProject} onClose={() => setOpening(false)} />}
      {finding && <Find pages={pages} project={project} projects={projects.map(named)} linked={family} sessions={sessions} onClose={() => setFinding(false)} onSession={show} onPlace={visitPlace} onProject={go} onPage={(p) => { visitPlace('docs'); setPage(p); }} />}
      <div className={says ? 'place' : 'place bare'}>
      <Slot name="who" className="whoover" />
      <div className="pagehere">
      <Boundary at={`${openId} ${unmade} ${project.path} ${place} ${visit}`} onBack={() => visitPlace('board')}>
        <Suspense fallback={null}>
        {openId ? (view && <Session key={view.id} view={view} start={starts.find((s) => s.id === view.first?.start)} onStart={() => visitPlace('start')} onThrow={() => setAsking('throw')} appOpen={withApp === view.id} sessions={sessions} linked={family} onSession={show} home={projects.find((p) => p.path === view.project)?.name ?? 'your project'} onHome={toProject} onBoard={() => visitPlace('board')} onShut={() => void close(view.id)} onDrawing={(id) => { visitPlace('studio'); setDrawn(id); setDrawnIn(view.id); }} onStudio={(k) => { visitPlace('studio'); setKind(k); }} onChecks={() => { visitPlace('settings'); setSettingsAt('checks'); }} onAgents={toAgents} uses={projects.some((p) => p.path === view.project && p.cairvio)} />)
          : unmade && !begun ? <NewProject key={unmade} at={unmade} onBegun={setUnmade} />
          : start && (open ? unmade || place === 'start' : place === 'start') ? start.quick ? <QuickStart key={start.id} s={start} project={project} sessions={sessions} onAgents={toAgents} onSession={(id) => { setPlace('board'); show(id); }} onThrow={() => { if (start.path) setAsking('throw'); else void cairvio.starting.drop(start.id).then(() => { setUnmade(null); setPlace('board'); }, () => undefined); }} /> : <Start onAgents={toAgents} onBoard={(key) => { if (isLoose(key)) setUnmade(key); else { setUnmade(null); visitPlace('storm'); } }} key={start.id} s={start} project={project} onSession={(id) => { setPlace('board'); setOpenId(id); }} onGone={() => { setUnmade(null); setPlace('board'); }} />
          : place === 'studio' ? <Studio key={`${project.path} ${visit}`} project={project} first={drawn} kind={kind} onSession={setOpenId} onBack={drawnIn && sessions.some((s) => s.id === drawnIn) ? () => { setWithApp(drawnIn); show(drawnIn); } : undefined} />
          : place === 'brand' ? <Brand key={`${project.path} ${visit}`} project={project} onBack={toProject} onSession={setOpenId} />
          : place === 'characters' ? <Cast key={project.path} project={project} onBack={toProject} onBoard={() => visitPlace('board')} onDrawing={(id) => { visitPlace('studio'); setDrawn(id); }} />
          : place === 'story' ? <Tale key={project.path} project={project} sounds={pages.includes('sounds')} onBack={toProject} onBoard={() => visitPlace('board')} />
          : place === 'paint' ? <Paint key={project.path} project={project} onBack={toProject} />
          : place === 'sounds' ? <Sounds key={project.path} project={project} onBack={toProject} story={pages.includes('story')} />
          : place === 'balance' ? <Balance key={project.path} project={project} onBack={toProject} onSession={setOpenId} />
          : place === 'ideas' ? <Ideas key={`${project.path} ${visit}`} project={project} {...(spot ? { from: spot } : {})} onBack={toProject} onSession={setOpenId} onPage={(p) => { setPage(p); setPlace('docs'); }} />
          : place === 'architecture' ? <Architecture key={`${project.path} ${visit}`} project={project} start={start} linked={family} onLinked={openLinked} onSession={setOpenId} onBack={toProject} />
          : place === 'project' ? <ProjectPage key={`${project.path} ${visit}`} project={named(project)} start={start} places={placesIn(project, open, pages)} linked={!project.path || looked === project.path || family.length ? family : null} whole={all} sessions={family.length ? inSight(sessions, project.path, family) : here} onPlace={visitPlace} onPlugins={toPlugins} onThink={(say) => { visitPlace('storm'); setThink(say); }} onCode={(at) => { visitPlace('ideas'); setSpot(at); }} onOpen={setOpenId} onDrawing={(id) => { visitPlace('studio'); setDrawn(id); }} />
          : place === 'collection' ? <Collection key={`${project.path} ${visit}`} project={project} onSession={show} onPage={(p) => { setPage(p); setPlace('docs'); }} onDrawing={(id) => { visitPlace('studio'); setDrawn(id); }} onArchitecture={() => visitPlace('architecture')} onIdeas={() => visitPlace('storm')} onBack={toProject} />
          : place === 'goes' ? <Goes key={`${project.path} ${visit}`} project={project} onSwitched={switched} onSession={setOpenId} onBack={toProject} />
          : place === 'storm' ? <Storm key={`${project.path} ${think}`} project={project} {...(think ? { about: { say: think } } : {})} sessions={here} onBack={() => visitPlace('board')} onSession={show} onPage={(p) => { setPage(p); setPlace('docs'); }} onDrawing={(id) => { visitPlace('studio'); setDrawn(id); }} />
          : place === 'allow' ? <Allow key={`${project.path} ${visit}`} project={project} onSession={setOpenId} onBack={toProject} />
          : place === 'scripts' ? <Scripts key={`${project.path} ${visit}`} project={project} onBack={toProject} />
          : place === 'settings' ? <Settings key={`${project.path} ${visit}`} project={project} first={settingsAt} onSwitched={switched} onSession={setOpenId} />
          : place === 'docs' ? <Docs key={`${project.path} ${visit}`} project={project} first={page} onOpen={setOpenId} onBack={toProject} />
          : <Cards pages={placesIn(project, open, pages)} onPlace={visitPlace} onAgents={toAgents} key={`${project.path} ${visit}`} project={project} linked={!project.path || looked === project.path || family.length ? family : null} whole={all} start={start} sessions={family.length ? inSight(sessions, project.path, family) : here} onSwitched={switched} onOpen={setOpenId} onPage={(p) => { setPage(p); setPlace('docs'); }} onIdeas={() => visitPlace('storm')} onDrawing={(id) => { visitPlace('studio'); setDrawn(id); }} />}
        </Suspense>
      </Boundary>
      </div>
      {!says && <footer className="dock talks"><div className="column"><Slot name="bar" /></div></footer>}
      {says && <footer className="dock"><div className="column">{open && !isSettled(open) ? <Along key={open.id} s={open} onSaid={() => visitPlace('start')} /> : <Say key={project.path} project={project} onOpen={setOpenId} onAgents={toAgents} />}<Slot name="bar" /></div></footer>}
      </div>
    </div>
  );
}

function Welcome({ addProject, waiting, hasBin, onStart, onBin, bins }: { addProject: (path?: string) => Promise<void>; waiting?: string | undefined; hasBin: boolean; onStart: (id: string) => void; onBin: () => void; bins: ReactNode }) {
  return (
    <main className="welcome">
      <img src={logo} alt="" width="86" height="96" />
      <span className="wordmark">CAIRVIO</span>
      <h1>What do you want to work on?</h1>
      <p>Pick a project you have, or start one with a few questions.</p>
      <Nearby onOpen={addProject} />
      <div className="choices"><button className="button" onClick={() => void addProject()}>Choose a folder</button><button className="button" onClick={() => onStart(waiting ?? 'new')}>{waiting ? 'Go on with the one you started' : 'Start a new one'}</button>{hasBin && <button className="button quiet" onClick={onBin}><Icon name="bin" />Bin</button>}</div>
      {bins}<Opened ready={false} />
    </main>
  );
}
