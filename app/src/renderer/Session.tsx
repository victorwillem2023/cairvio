import { Fragment, useEffect, useRef, useState, memo } from 'react';
import type { Agent, Item, Linked, Pointed, SessionInfo, SessionView, Stage, Start, Step, Trouble } from '../shared/types';
import { LOOKED, summary } from '../engine/steps';
import { usedIn } from '../shared/using';
import { Tried } from './Tried';
import { modelName, NAMES } from '../shared/agents';
import { ModelNow } from './ModelNow';
import { Ask } from './Ask';
import { Composer, hasUnsent } from './Composer';
import { PlanFirst } from './PlanFirst';
import { Diff } from './Diff';
import { Divider, talkWide } from './Divider';
import { HowFree } from './HowFree';
import { AtopHint, useAtop } from './Atop';
import { ProgramCard } from './Program';
import { Icon } from './Icon';
import { NextCard, useNext } from './Next';
import { Now } from './Now';
import { Live } from './Live';
import { LOCAL, Markdown } from './Markdown';
import { PullCard } from './PullCard';
import { act, FlowBar } from './FlowBar';
import { PANELS, ProofPanel, type Panel } from './Proof';
import { isHeavy } from '../shared/decided';
import { flowOf, type FlowAct, type StepId } from '../shared/flow';
import { ProofLine } from './ProofLine';
import { Looks } from './Looks';
import { EffectCard } from './Shape';
import { ChangesCard, Checks, Earlier, Pictures, Plan, Review } from './Reports';
import { AddLeg, Legs } from './Legs';
import { PackageNews } from './Packages';
import { PointButton } from './PointButton';
import { BecomesLabel } from './Becomes';
import { FitCard } from './Fitting';
import { HabitCard } from './Habits';
import { AddButton, useAdd, useScans } from './Scan';
import { SecondCard } from './Second';
import { Examples } from './Replay';
import { Menu } from './Menu';
import { HandyCard } from './Scripts';
import { TryIt } from './TryIt';
import { VerdictCard } from './Verdict';
import { BriefCard } from './Brief';
import { DecidedCard } from './Decided';
import { Ending } from './Ending';
import { heavyFolds, ideaOf, offerNow } from '../shared/ending';
import { ChatCardRow, keptOf, KeepSystem, LostCard } from './ChatCard';
import { useFinds } from './Worth';
import { WantedCard } from './Wanted';
import { LearnedCard, SpikeTop } from './Spike';
import { Games } from './Exported';
import { saysGame } from '../shared/exported';
import { Concepts, useDrawing } from './Concepts';
import { agentSaid } from '../shared/plain';
import { Easel, said as saidWhy } from './Studio';
import { Both } from './Both';
import { PlayBar, Versions } from './First';
import { NotInHere } from './NotInHere';
import { pairOf } from '../shared/ways';
import { isPlaying } from '../shared/quick';

const { cairvio } = window;
/** So many rows of a long talk are drawn at once. */
const PAGE = 150;
/** A scan leaves the list once it really went along: then it comes in as news. */
const unsent = (l: Pointed[]) => l.filter((p) => p.scan);
const REACHED: Record<Stage, string> = { plan: 'You approved the plan', build: 'It works in its own folder, main stays safe', check: 'All checks passed', commit: 'Saved after your yes', push: 'On GitHub' };
const TROUBLE = (name: string): Record<Trouble['kind'], string> => ({ limit: `Your ${name} plan was used up`, signin: `${name} no longer knew you`, hooks: `${name} didn’t follow the stop points yet`, offline: 'The connection was gone', stopped: 'It stopped halfway', stuck: 'It hit the same mistake three times' });

export function Session({ appOpen = false, view, sessions, linked, onSession, onDrawing, onStudio, onChecks, onAgents, uses, start, onStart, onThrow, onShut, home, onHome, onBoard }: { /** To the board of its project. */ onBoard: () => void; /** The name of its project. */ home: string; /** To the page of its project. This session stays as it is. */ onHome: () => void; /** The start of its project, when this makes a first version of an app. */ start?: Start | undefined; onStart: () => void; onThrow: () => void; /** Closes this session. */ onShut: () => void; /** Its app is open from the start. */ appOpen?: boolean; /** To the checks in Settings. */ onChecks: () => void; /** To the agents there. */ onAgents: () => void; /** Its project uses Cairvio. */ uses: boolean; onStudio: (kind: string) => void; onDrawing: (id: string) => void; view: SessionView; sessions: SessionInfo[]; linked: Linked[]; onSession: (id: string) => void }) {
  const end = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const top = useRef(0);
  const list = useRef<HTMLOListElement>(null);
  const toEnd = () => { if (follow.current) end.current?.scrollIntoView({ block: 'end' }); };
  useEffect(toEnd, [view]);
  const busy = view.state === 'working';
  const first = view.first && start;
  /** Their yes is being carried out: nothing can be said to a version anymore. */
  const saving = Boolean(first && isPlaying(first) && (first.quick!.going || (first.doing && first.quick!.look?.open)));
  const [again, setAgain] = useState(false);
  const [both, setBoth] = useState(false);
  const q = view.question;
  const [finds, setFinds] = useFinds();
  const next = useNext(view, sessions, view.stages.includes('commit') && !busy && !view.first && !view.spike && !view.chatCards?.some((c) => c.asked));
  const system = keptOf(view, sessions, finds), offer = offerNow(view, { keep: Boolean(system && !system.find.into), next: Boolean(next) });
  const idea = ideaOf(view), ideaCard = idea && <ChatCardRow key={idea.id} view={view} now={idea} sessions={sessions} onSession={onSession} />;
  /** Also after a stop halfway: what is there can be good enough to go on with. */
  const bar = first && (!q || q.kind === 'trouble') ? first : null;
  /** Only the newest pictures stand open. */
  const lastSight = view.items.findLast((it) => it.kind === 'pictures' || it.kind === 'seen');
  const newestChecks = view.items.findLast((it) => it.kind === 'checks');

  // only the app on top asks its engines for something, and only while its own work isn't on main yet
  const engines = linked.some((l) => l.root && l.path === view.project) && !view.stages.includes('commit') && !view.spike ? linked.filter((l) => !l.root && l.path) : [];
  const [adding, setAdding] = useState(false);
  const waiter = sessions.find((s) => s.id === view.waiting);

  // The app opens by itself each time the agent hands something over to try; closed, it stays closed until the next time.
  const turn = view.app?.turn ?? 0;
  /** The app is open beside it from the start, and takes changes in by itself. */
  const live = Boolean(view.beside) && !view.stages.includes('push');
  const [app, setApp] = useState(live || appOpen);
  /** The person opened it with a press, after this many hand-overs. A later one opens it by itself. */
  const [asked, setAsked] = useState<number | null>(null);
  const [page, setPage] = useState<{ url: string }>();
  const [pointed, setPointed] = useState<Pointed[]>([]);
  const [planFirst, setPlanFirst] = useState(false);
  const [draft, setDraft] = useState<{ text: string }>();
  /** Words that came in from the app stand in the box, so what is sent isn't all the person's own. */
  // the mark stays with the words, so words of the app never come back as the person's own
  const foreign = `session ${view.id}, with words of the app`;
  const [mixed, setMixed] = useState(() => hasUnsent(foreign));
  const mixes = useRef(0);
  const into = { session: view.id };
  const [why, setWhy] = useState('');
  const { add, adding: coming } = useAdd(into, setWhy);
  useEffect(() => {
    return cairvio.app.onSaid((s) => { if (s.session !== view.id) return; if (s.text) { mixes.current++; setMixed(true); setDraft({ text: s.text }); } const p = s.pointed; if (p) setPointed((l) => [...l, p]); });
  }, [view.id]);
  useScans({ session: view.id }, (all) => setPointed((l) => [...l.filter((p) => !p.scan), ...all]));
  const shown = useRef(view.state === 'quiet' ? turn : 0);
  useEffect(() => { if (!busy && turn > shown.current) { shown.current = turn; setPage(undefined); setApp(true); } }, [turn, busy]);

  const atop = useAtop(view.id, turn, busy);
  const { promised } = view;
  /** What stands beside the talk in the place of the app. */
  const [panel, setPanel] = useState<Panel | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  /** The person watches a test: it needs the app on the screen until it is done. */
  const [watching, setWatching] = useState(false);
  useEffect(() => { setHeld(null); }, [view.verdict?.look, view.state]);
  const flow = flowOf(view);
  const watch = () => { setPanel(null); if (!app) { setPage(undefined); setAsked(turn); setApp(true); } };
  /** Does tests while the person watches, and then shows what came of it. */
  const watchThese = (tests: number[]) => {
    watch(); setHeld(null); setWatching(true);
    void cairvio.app.try(view.id, tests).catch(() => 'That didn’t work. Try it again.').then((why) => { setWatching(false); setHeld(why); if (!why) { setOpened(tests.length === 1 ? rowOf(view, tests[0]!) : null); setPanel('proof'); } });
  };
  const show = (step: StepId, row?: string) => {
    if (watching) return;
    if (step === 'checks' || step === 'proof' || step === 'review') { setPanel(row === undefined && panel === step ? null : step); if (row !== undefined) setOpened(row); return; }
    follow.current = step === 'yes';
    if (step === 'pull') { list.current?.querySelector('.pullcard')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    if (step === 'yes') toEnd(); else list.current?.querySelector(step === 'plan' ? '.plancard' : '.changedcard')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const onAct = (what: FlowAct) => act(view.id, what, { show, watch: watchThese });

  const drawing = useDrawing(view.project, view.concepts?.drawing);
  const [version, setVersion] = useState<string | null>(null);
  // It also gets longer without news: a picture comes in, or the app or a question opens beside it and leaves less room.
  // A drawing takes its place, so what comes back after it is watched again.
  useEffect(() => {
    const watch = new ResizeObserver(toEnd);
    for (const el of [list.current, end.current?.parentElement]) if (el) watch.observe(el);
    return () => watch.disconnect();
  }, [version]);
  const plan = view.items.findLast((it) => it.kind === 'plan' && it.state !== 'older');

  /** A plan waits already, so asking for one would say nothing. */
  const asksPlan = plan?.kind === 'plan' && plan.state === 'open';
  const lit = (id: string) => view.verdict?.lines.some((l) => l.id === id);
  const kept = view.stages.includes('commit');
  /** Never folded away, also not while it works. The small choices stand in the box at the end. */
  const heavy = view.decided?.filter(isHeavy) ?? [];
  const replayed = view.replayed;
  const ran = replayed && (replayed === 'busy' || replayed.cannot || replayed.list.length > 0) && <Examples session={view.id} now={replayed} />;
  const rows = view.items.filter((it, i) => it.kind !== 'intent' && (it.kind !== 'effect' || kept) && !onlyProof(it, view.items[i + 1]) && !(view.spike && i === 0 && it.kind === 'you'));
  // the start stays where it is while the person reads there, and moves along once they are at the end again
  const newest = Math.max(0, rows.length - PAGE);
  const [hidden, setHidden] = useState(newest);
  const before = Math.min(hidden, newest);
  useEffect(() => { if (follow.current && newest - before > PAGE) setHidden(newest); }, [newest, before]);
  // after everything the page remembers, or it can't be shown when it opens
  if (drawing && version) {
    const waits = plan?.kind === 'plan' && plan.state === 'open';
    return <Easel key={version} d={drawing} first={version} use={!waits ? (view.concepts?.by ? 'Use this one' : 'Build it like this') : view.concepts?.plan === plan.text ? 'Yes, build it like this' : ''} {...(view.concepts?.by ? { notYet: 'Answer the plan first' } : {})} onBack={() => setVersion(null)} onSession={onSession} {...(view.stages.includes('commit') ? {} : { onUse: async (v: string, made?: { name: string; bytes: Uint8Array }[]) => { await cairvio.concepts.pick(view.id, v, made); setVersion(null); } })} />;
  }
  const pair = both && first ? pairOf(first, view.id) : null;
  if (pair && first && isPlaying(first)) return <Both s={first} pair={pair} busy={sessions.filter((s) => s.state === 'working').map((s) => s.id)} onBack={() => setBoth(false)} onTake={async (id) => { await cairvio.both.close(); void cairvio.starting.buildOn(first.id, id).catch((e: unknown) => setWhy(String((e as Error).message))); setBoth(false); onStart(); }} />;
  const firstWords = view.items.find((it) => it.kind === 'you');
  const trying = view.trying && <TryIt session={view.id} trying={view.trying} promises={promised?.rows} first={!q && view.verdict?.state !== 'look'} onWatch={watch} />;
  return (
    <main className="main">
      <header className="top">
        {/* only where the open app takes the place of the list of projects */}
        <button className="tool home" aria-label={`Back to ${home}`} title={`Back to ${home}. This work stays open.`} onClick={onHome}><Icon name="back" /></button>
        <h1>{view.spike ? 'Trying an idea first' : first?.name || view.title}{view.card && <span className="soft"> #{view.card}</span>}</h1>
        {first && <Versions s={first} at={view.id} onSession={onSession} />}
        {waiter && <button className="button quiet" title={waiter.title} onClick={() => onSession(waiter.id)}><Icon name="back" /><span className="cut">For “{waiter.title}”</span></button>}
        {flow && (app || panel) ? <div className="switch sidetabs" role="group" aria-label="Beside the talk">
          {(view.app || live) && <button aria-pressed={app && !panel} onClick={watch}>Your app</button>}
          {PANELS.map(([id, name]) => <button key={id} disabled={watching} aria-pressed={panel === id} onClick={() => setPanel(id)}>{name}</button>)}
        </div> : (view.app || live) && !app && <button className="button quiet" title="Open the app" onClick={() => { setAsked(turn); setApp(true); }}><Icon name="app" />Open the app</button>}
        {atop.now && !view.spike && <button className="button quiet" disabled={atop.opening} title="The real level editor, with Cairvio’s bar on top" onClick={() => void atop.open()}>{atop.opening ? <span className="spin" /> : <Icon name="pad" />}<span className="cut">{atop.now.open && !atop.opening ? 'Back to Godot' : 'Open in Godot'}</span></button>}
        <Menu label="More" className="tool" onPick={(v) => (v === 'engine' ? setAdding(!adding) : void cairvio.terminal(view.id))} items={[...(engines.length ? [{ value: 'engine', label: 'Change an engine first', act: true }] : []), { value: 'terminal', label: 'Go on in your terminal', act: true, off: !view.agentId || busy }]}><Icon name="more" /></Menu>
        {first && isPlaying(first) ? <button className="button quiet" onClick={onThrow}>Throw it away</button> : <button className="button quiet" title="Close this session" onClick={onShut}><Icon name="close" />Close</button>}
      </header>
      <AtopHint {...atop} />
      {adding && engines.length > 0 && <AddLeg session={view.id} engines={engines} onClose={() => setAdding(false)} />}
      {view.legs && <Legs id={view.id} legs={view.legs} app={view.project.split(/[\\/]/).at(-1)!} sessions={sessions} onSession={onSession} />}
      {view.spike && <SpikeTop view={view} spike={view.spike} />}
      {flow && <FlowBar flow={flow} held={held} at={panel} onStep={show} onAct={onAct} />}
      <div className={app || panel ? 'halves split' : 'halves'} style={app || panel ? talkWide() : undefined}>
      <div className="talk">
      <div className="scroll" onScroll={(e) => {
        // only scrolling up lets go of the end, not a timeline that got longer
        const el = e.currentTarget;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) follow.current = true;
        else if (el.scrollTop < top.current - 2) follow.current = false;
        top.current = el.scrollTop;
        // at the end the browser must not hold on to a card that moves up: that looks like the person scrolling up
        el.style.overflowAnchor = follow.current ? 'none' : '';
      }}>
        {live && !view.items.length && <div className="column soft"><p>Your app is open here. Say what you want to change, or press Point and click it.</p><p>What the agent changes shows here a moment later, and it sees what you see.</p>{!view.first && <NotInHere session={view.id} project={view.project} now={sessions.map((s) => `${s.id}${s.state}`).join()} onSession={onSession} />}</div>}
        <ol className="column timeline" ref={list} onClick={(e) => {
          const link = (e.target as Element).closest('a');
          if (link && LOCAL.test(link.href)) { e.preventDefault(); setPage({ url: link.href }); setPanel(null); setAsked(turn); setApp(true); }
        }}>
          {before > 0 && <li><button className="button quiet" onClick={() => setHidden(Math.max(0, before - PAGE))}>Show what came before</button></li>}
          {rows.slice(before).map((it, i, all) => <Fragment key={it.id}><Row {...(it === plan || (view.spike && it.kind === 'plan') ? { view } : it === newestChecks ? { view } : {})} session={view.id} item={it} last={i === all.length - 1} past={it !== lastSight} busy={busy} agent={view.agent ?? 'claude'} {...(it.kind === 'second' && view.looked ? { listed: true } : {})} />{it === plan && drawing && !view.concepts?.by && <Concepts d={drawing} picked={view.concepts?.picked} onOpen={(v) => { setApp(false); setVersion(v); }} />}{it === firstWords && <BecomesLabel session={view.id} done={view.stages.includes('commit')} />}{view.brief && it === firstWords && <BriefCard session={view.id} brief={view.brief} done={view.stages.includes('commit')} folded={Boolean(view.changes?.length)} />}</Fragment>)}
          {!flow && !view.verdict && trying && <li className="report">{trying}</li>}
          {!flow && !view.verdict && ran && <li className="report">{ran}</li>}
          {drawing && view.concepts?.by && <Concepts d={drawing} asked picked={view.concepts.picked} onOpen={(v) => { setApp(false); setVersion(v); }} />}
          {busy && view.handy && <HandyCard session={view.id} now={view.handy} />}
          {!flow && view.verdict && <VerdictCard verdict={view.verdict} waits={Boolean(q) || busy} behind={ran && lit('ran') ? { ran } : {}}>{ran && !lit('ran') && ran}{trying}</VerdictCard>}
          {!flow && !view.spike && Boolean(view.changes?.length) && !busy && ((view.verdict && !(view.verdict.state === 'busy' && view.verdict.lines.some((l) => l.tone === 'busy' && l.id !== 'guards'))) || view.stages.includes('commit')) && <li><ProofLine session={view.id} /></li>}
          {heavy.length > 0 && <DecidedCard session={view.id} all={heavy} done={view.stages.includes('commit')} busy={busy} folded={heavyFolds(view)} />}
          {view.chatCards?.filter((c) => c !== idea).map((c) => <ChatCardRow key={c.id} view={view} now={c} sessions={sessions} onSession={onSession} />)}
          {!busy && saysGame(view.items.flatMap((it) => (it.kind === 'say' ? [it.text] : []))) && <li><Games project={view.project} turn={turn} /></li>}
          {view.cardLost && !busy && <LostCard session={view.id} />}
          {system && !busy && (system.find.into || offer === 'keep') && <KeepSystem key={system.card.id} card={system.card} find={system.find} onNow={setFinds} onSession={onSession} />}
          {offer === 'idea' && ideaCard}
          {view.wanted && <WantedCard key={view.wanted.id} session={view.id} now={view.wanted} project={view.project} making={sessions.find((s) => s.id === view.wanted!.into)?.state} onStudio={onStudio} onSession={onSession} />}
          {offer === 'rest' && !(first && isPlaying(first)) && !view.wanted && !view.handy && <><HabitCard project={view.project} session={view.id} /><FitCard project={view.project} session={view.id} /></>}
          {view.spike?.note && <LearnedCard view={view} spike={view.spike} onSession={onSession} />}
          {offer === 'rest' && view.stages.includes('push') && <PackageNews project={view.project} onOpen={onSession} />}
          <ProgramCard key={`program ${view.id}`} session={view.id} busy={busy} />
          {view.pull && !busy && <PullCard session={view.id} pull={view.pull} here={view.landed === 'main'} />}
          {!busy && <Ending view={view} idea={offer !== 'idea' && ideaCard} onAct={onAct} />}
          {offer === 'next' && next && !view.live && <NextCard project={view.project} card={next} onSession={onSession} onBoard={onBoard} />}
          {view.live && <li className="say"><Markdown text={agentSaid(view.live)} /></li>}
          {(busy ? !view.live : view.doing) && <Now doing={view.doing} looks={view.looks === true} onStop={busy ? () => void cairvio.stop(view.id) : undefined} />}
          {view.wakeAt && <li className="soft thinking"><Icon name="clock" />Goes on by itself at {new Date(view.wakeAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Keep this program open.{!busy && <button className="link" onClick={() => void cairvio.stop(view.id)}>Stop</button>}</li>}
        </ol>
        <div ref={end} />
      </div>
      <footer className="dock"><div className="column">
        {q && <Ask key={q.id} q={q} session={view.id} onAnswer={(keys) => cairvio.answer(view.id, q.id, keys)} />}
        {why && <p className="notice" role="alert">{why}</p>}
        {bar && <PlayBar s={bar} view={view} asking={again} setAsking={setAgain} onBoth={() => setBoth(true)} onStart={onStart} onSession={onSession} />}
        {!(again && bar) && !saving && <Composer keep={mixed ? foreign : `session ${view.id}`} onFiles={add} adding={coming} before={<><AddButton into={into} got={pointed.filter((p) => p.scan).length} onFiles={add} />{app && !panel && <PointButton onPointed={(p) => setPointed((l) => [...l, p])} />}</>} under={<>{!asksPlan && !view.spike && <PlanFirst on={planFirst} onSet={setPlanFirst} />}<HowFree session={view.id} project={view.project} asks={view.asks} agent={view.agent ?? 'claude'} onChecks={onChecks} /><ModelNow view={view} uses={uses} onSettings={onAgents} onWhy={setWhy} /></>} draft={draft} onDraft={() => setDraft(undefined)} placeholder={q ? 'Or say it in your own words' : view.first ? 'What should be different?' : live && !view.items.length ? 'What should feel different?' : app && view.app ? 'Say what should change, or point at it' : 'Say what should change'} pointed={pointed} onDrop={(id) => { if (pointed.some((p) => p.id === id && p.scan)) void cairvio.scan.drop(id); setPointed((l) => l.filter((p) => p.id !== id)); }}
          onSend={(t) => { follow.current = true; const going = cairvio.say(view.id, t, pointed.map((p) => p.id), !mixed, planFirst && !asksPlan), was = mixes.current; setPlanFirst(false); setWhy(''); going.then(() => { if (mixes.current === was) setMixed(false); }, () => { setPlanFirst(planFirst); if (mixed) { mixes.current++; setMixed(true); } }); setPointed(unsent); return going; }} onStop={busy ? () => cairvio.stop(view.id) : undefined} />}
        {view.account === 'key' && <p className="foot amber">Uses an API key, billed per use</p>}
      </div></footer>
      </div>
      {(app || panel) && <Divider />}
      {app && <Live growing={Boolean(view.first)} away={panel !== null} session={view.id} turn={live ? 0 : turn} own={live} asked={asked === turn} busy={busy} page={page} onDraw={() => cairvio.studio.copy(view.project).then(onDrawing)} onPointed={(p) => setPointed((l) => [...l, p])} onSay={(t, now, typed) => { follow.current = true; void cairvio.say(view.id, t, [...pointed, ...(now ? [now] : [])].map((p) => p.id), typed).catch((e: Error) => setWhy(saidWhy(e))); setPointed(unsent); }} onClose={() => { setApp(false); setPage(undefined); }} />}
      {panel && <ProofPanel view={view} at={panel} busy={busy} row={opened} onRow={setOpened} onAct={onAct} onWatch={watchThese} onSession={onSession} onClose={() => setPanel(null)} />}
      </div>
    </main>
  );
}

/** One command right before the card it leads to adds a row and no news, so only the card shows. What it did in the app is news: its pictures stand there. */
const CARDS = new Set<Item['kind']>(['stage', 'checks', 'review', 'pictures', 'changes']);
const onlyProof = (it: Item, next?: Item) => it.kind === 'work' && next !== undefined && CARDS.has(next.kind) && it.steps.length === 1 && it.steps[0]!.state === 'ok' && it.steps[0]!.kind !== 'app';

/** Where a test stands in the list of what you get: with the promise it shows, or on its own. */
const rowOf = (view: SessionView, test: number) => view.promised?.rows.find((r) => view.trying?.tests[test]?.proves?.includes(r.id))?.id ?? `t${test}`;

const HEARD = { waits: 'Sent. It reads this in a moment', read: 'It read this', back: 'Not passed on, because you pressed Stop' };

/** `view`: only for the plan that counts, and for the newest checks. */
const Row = memo(function Row({ session, item, last, busy, agent, view, past, listed = false }: { /** Newer pictures came after these. */ past: boolean; listed?: boolean; view?: SessionView; session: string; item: Item; last: boolean; busy: boolean; agent: Agent }) {
  switch (item.kind) {
    case 'you': return <li className={`you${item.heard ? ` ${item.heard}` : ''}`}><p>{item.shown ?? item.text}</p>{item.pointed?.map((p) => <span key={p.id} className="at">{p.picture && <img src={p.picture} alt="" />}{p.label}</span>)}{item.heard && (item.heard !== 'read' || busy) && <small className="heard" role="status">{item.heard === 'read' && <Icon name="ok" size={12} />}{HEARD[item.heard]}</small>}</li>;
    case 'elsewhere': return !item.text ? <li className="soft from-us"><p>{item.reply}</p></li> : <><li className="you"><p>{item.text}</p>{item.pointed?.map((p) => <span key={p.id} className="at">{p.picture && <img src={p.picture} alt="" />}{p.label}</span>)}</li><li className="soft from-us"><p>{item.reply}</p></li></>;
    case 'busy': return <li className="soft from-us"><p>{item.text}</p></li>;
    case 'say': return <li className="say"><Markdown text={agentSaid(item.text)} /></li>;
    case 'plan': return view?.spike ? <li className="say"><Markdown text={agentSaid(item.text)} /></li> : <Plan item={item} view={view} />;
    case 'changes': return <ChangesCard session={session} changes={item.changes} />;
    case 'effect': return <EffectCard effect={item.effect} past />;
    case 'intent': return null; // the promises on top show it
    case 'second': return <SecondCard session={session} item={item} agent={agent} busy={busy} listed={listed} />;
    case 'checks': return <Checks checks={item.checks} tries={item.tries} {...(view ? { view } : {})} />;
    case 'review': return <Review rounds={item.rounds} />;
    case 'pictures': { const card = <Pictures session={session} pictures={item.pictures} />; return past ? <Earlier name="Earlier pictures" count={item.pictures.length}>{card}</Earlier> : card; }
    case 'seen': { const card = <Looks session={session} looks={item.looks} busy={busy} />; return past ? <Earlier name="How it looked then" count={item.looks.length}>{card}</Earlier> : card; }
    case 'stage': return <li className="stage"><Icon name="ok" />{REACHED[item.stage]}</li>;
    case 'trouble': return <li className="stage bad"><Icon name="alert" />{TROUBLE(NAMES[item.by ?? agent].short)[item.trouble.kind]}{(item.trouble.kind === 'stopped' || item.trouble.kind === 'offline') && item.trouble.detail && <details><summary>Details</summary><pre>{item.trouble.detail}</pre></details>}</li>;
    case 'came': return <li className="stage"><Icon name="ok" />{item.byHand ? `This goes on without waiting for ${item.name}` : `${item.name} ${item.version ? `${item.version} is out` : 'is ready'}, so this goes on`}</li>;
    case 'back': return <li className="stage"><Icon name="reload" />{item.repair ? 'Cairvio sent it back to repair' : 'Cairvio sent it back once to tidy up'}<span className="dim">{item.facts.join(', ')}</span></li>;
    case 'hands': return <li className="stage"><Icon name="start" />{item.to === item.from ? 'Continued with a fresh memory' : `${NAMES[item.to].short} goes on where ${NAMES[item.from].short} stopped`}</li>;
    case 'work': return <Work session={session} steps={item.steps} />;
  }
});

function Work({ session, steps }: { session: string; steps: Step[] }) {
  const [shown, setShown] = useState(false);
  // a step that got a no didn't fail: the person decided that
  const failed = steps.filter((s) => s.state === 'failed' && s.said !== 'no').length;
  const yes = steps.filter((s) => s.said === 'yes' || s.said === 'always').length, no = steps.filter((s) => s.said === 'no').length;
  // what it tried last stands open; the ones before it are with the steps
  const tried = steps.findLast((s) => s.kind === 'app' && s.label !== LOOKED && usedIn(s.output));
  return (
    <li className="work">
      <button aria-expanded={shown} onClick={() => setShown(!shown)}>
        <span className="tiles" aria-hidden="true">{[...new Set(steps.map((s) => s.kind))].slice(0, 5).map((k) => <Icon key={k} name={k} size={14} />)}</span>
        <span className="name">{summary(steps)}</span>
        {(yes > 0 || no > 0) && <span className="soft">{[yes && `you allowed ${yes}`, no && `you said no to ${no}`].filter(Boolean).join(', ')}</span>}
        {failed > 0 && <span className="red">{failed} didn’t work</span>}
        <span className={shown ? 'flip' : ''}><Icon name="down" size={14} /></span>
      </button>
      {tried && <Tried session={session} which={usedIn(tried.output)!} />}
      {shown && <ol>{steps.map((s) => <StepRow key={s.id} session={session} step={s} />)}</ol>}
    </li>
  );
}

const SAID = { yes: 'you said yes', always: 'you said yes, and don’t ask again', no: 'you said no' };
function StepRow({ session, step }: { session: string; step: Step }) {
  const [open, setOpen] = useState(false);
  const used = step.kind === 'app' ? usedIn(step.output) : null;
  const more = step.detail || step.output || step.patch;
  const line = (
    <><Icon name={step.kind} size={14} /><span className="name">{step.label}{step.model && <span className="soft"> · {modelName(step.model)}</span>}{step.inner ? <span className="soft"> · {step.inner} steps</span> : null}{step.said && <span className="soft"> · {SAID[step.said]}</span>}</span>
      {step.state === 'busy' ? <span className="spin" /> : step.said === 'no' ? null : step.state === 'failed' ? <span className="red">Didn’t work</span> : <span className="green"><Icon name="ok" size={13} /></span>}</>
  );
  return <li>{more ? <details onToggle={(e) => setOpen(e.currentTarget.open)}><summary>{line}</summary>{used ? open && <Tried session={session} which={used} /> : step.patch ? <Diff patch={step.patch} /> : <pre>{[step.detail, step.output].filter(Boolean).join('\n\n')}</pre>}</details> : <div>{line}</div>}</li>;
}
