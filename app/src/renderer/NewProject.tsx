import { useEffect, useRef, useState } from 'react';
import { isLoose, type Given, type LooseBoard } from '../shared/storm';
import type { SessionInfo } from '../shared/types';
import { Composer, hasUnsent, keepUnsent } from './Composer';
import { Icon } from './Icon';
import { SignInFirst } from './SignIn';
import { said } from './Studio';
import { Storm } from './Storm';
import { Art } from './WallCard';
import { HowItStarts, madeNow, MayAdd, wayNow, type Picked } from './Ways';
import { sameIdea, Understood, useHeard, type Kind } from './Understood';
import { MayStart } from './StartsIn';
import type { Heard, MadeHow, StartTool } from '../shared/types';

const { cairvio } = window;
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What comes along from the ideas board, on the page of a new project. */
export function FromBoard({ g, onOpen }: { g: Omit<Given, 'start'>; onOpen?: (() => void) | undefined }) {
  return (
    <section className="from-board" aria-label="From your ideas board">
      <header><strong>From your ideas board</strong>{onOpen && <button className="link" onClick={onOpen}>Open the board</button>}</header>
      {g.kept.length > 0 ? <ul>{g.kept.map((k, i) => <li key={i} title={k.more}>{k.art ? <Art art={k.art} /> : <span className="art" />}<span>{k.text}</span></li>)}</ul> : <p className="soft">You didn’t keep an idea there, so only the words you threw in come along.</p>}
      <p className="soft">{[g.concept && `With the concept “${g.concept.name}”.`, g.kept.length > 0 && 'The agent builds on these.', g.gone.length > 0 && `It leaves out the ${many(g.gone.length, 'idea')} you dropped.`].filter(Boolean).join(' ')}</p>
    </section>
  );
}

/** What pressing "Just build it" or "Plan it first" should do next once the idea has been read. */
export function startStep(way: 'quick' | 'begin', now: Picked | null, { hasStart, unsure, kind }: { hasStart: boolean; unsure: boolean; kind?: Kind }):
  | { kind: 'ask-kind' } | { kind: 'may-start'; tool: StartTool } | { kind: 'may-add'; blender: boolean } | { kind: 'elsewhere'; message: string } | { kind: 'go' } {
  if (way === 'quick' && !hasStart && unsure && !kind) return { kind: 'ask-kind' };
  if (now && typeof now === 'object') return { kind: 'may-start', tool: now };
  if (now === 'godot' || now === 'blender') return { kind: 'may-add', blender: now === 'blender' };
  if (now === 'unity' || now === 'unreal') return { kind: 'elsewhere', message: `Make an empty project in ${now === 'unity' ? 'Unity' : 'Unreal'} first, and open its folder here. Cairvio then suggests the plugin that lets your agent work in it.` };
  return { kind: 'go' };
}

/** What plugins can start a project in. None when that can't be looked up now: then it goes on without them. */
function useStarts(): StartTool[] {
  const [starts, setStarts] = useState<StartTool[]>([]);
  useEffect(() => { let here = true; void cairvio.starting.starts().then((l) => { if (here) setStarts(l); }, () => undefined); return () => { here = false; }; }, []);
  return starts;
}

/** The first sentence about a new project, and the ways to start it. `board`: the ideas board it starts from. */
function Begin({ given, onWall, onBegun }: { given: Given | null; onWall: (key: string) => void; onBegun: (id: string) => void }) {
  const [why, setWhy] = useState(''), [words, setWords] = useState(''), [busy, setBusy] = useState(false);
  const run = (what: () => Promise<void>) => { setBusy(true); setWhy(''); return what().catch((e: unknown) => { setWhy(said(e)); setBusy(false); }); };
  /** The words changed here wait in the box while the person looks at the board again. */
  const box = given && `begin ${given.key}`;
  const [pick, setPick] = useState<Picked | null>(null);
  /** What they pressed, while it waits for the one question about adding something. */
  const [asking, setAsking] = useState<{ way: 'quick' | 'begin'; blender: boolean; tool?: StartTool } | null>(null);
  /** What the idea is: read by a small AI, and corrected by the person. */
  const idea = useHeard(words, Boolean(given?.start)), [told, setKind] = useState<{ kind: Kind; of: string } | null>(null), kind = told && sameIdea(told.of, words) ? told.kind : undefined, [needs, setNeeds] = useState<'quick' | null>(null);
  useEffect(() => setNeeds(null), [words]);
  const nowOf = (heard: Heard | null | undefined, k = kind) => ({ words, ...(heard ? { heard } : {}), answers: k ? { kind: k } : {} });
  const starts = useStarts(), by = given?.start ? null : wayNow(nowOf(idea.heard), pick, starts), elsewhere = by === 'unity' || by === 'unreal';
  const press = async (way: 'quick' | 'begin', k = kind) => {
    if (given?.start && way === 'begin') return go(way);
    setBusy(true); setNeeds(null); setWhy('');
    // pressed before it was read: it waits for that a moment, so nothing is made from a guess that could be better
    const heard = await idea.read(), now = wayNow(nowOf(heard, k), pick, starts);
    setBusy(false);
    // a plan asks this as its first question; a version in one go has no other moment for it
    const step = startStep(way, now, { hasStart: Boolean(given?.start), unsure: heard?.kind === 'unsure', kind: k });
    if (step.kind === 'ask-kind') setNeeds('quick');
    else if (step.kind === 'may-start') setAsking({ way, blender: false, tool: step.tool });
    else if (step.kind === 'may-add') setAsking({ way, blender: step.blender });
    else if (step.kind === 'elsewhere') setWhy(step.message);
    else await go(way, madeNow(pick), k);
  };
  const onKind = (k: Kind) => { setKind({ kind: k, of: words }); if (needs) void press(needs, k); };
  const go = (way: 'quick' | 'begin', made?: MadeHow, k = kind) => run(async () => {
    const there = way === 'begin' ? given?.start?.id : undefined;
    if (there) await cairvio.starting.board(there, words);
    const id = there ?? await cairvio.starting[way](words, given?.key, made, k);
    if (box) keepUnsent(box, '');
    onBegun(id);
  });
  const wall = () => run(async () => {
    const key = await cairvio.storm.begin();
    if (words.trim()) { const id = await cairvio.storm.add(key, words, { x: 0, y: 0 }); void cairvio.storm.wild(key, 'wild', [id]).catch(() => undefined); }
    onWall(key);
  });
  const none = busy || !words.trim();
  return (
    <main className="main">
      <header className="top">{given && <button className="tool" aria-label="Back to the board" onClick={() => onWall(given.key)}><Icon name="back" /></button>}<h1>New project</h1></header>
      <div className="scroll"><div className="column"><section className="begin">
        <h2>{given ? 'Start from your board' : 'What do you want to make?'}</h2>
        <SignInFirst />
        {given && <FromBoard g={given} />}
        <Composer focus {...(box ? { keep: box, first: hasUnsent(box) ? '' : given.start?.words ?? given.said[0] ?? '' } : {})} placeholder="I want an app that plans our dinners for the week" onWords={(w) => { setWords(w); setAsking(null); }} onSend={() => undefined} />
        {!given?.start && !asking && <Understood words={words} heard={idea.heard} busy={idea.busy} kind={kind} needs={needs !== null} onKind={onKind} />}
        {!given?.start && !asking && <HowItStarts idea={nowOf(idea.heard)} starts={starts} pick={pick} onPick={setPick} />}
        {asking?.tool && <MayStart tool={asking.tool} busy={busy} onBack={() => setAsking(null)} onNo={() => void go(asking.way, { with: 'code', add: [] })} onYes={(m) => go(asking.way, m)} />}
        {asking && !asking.tool && <MayAdd busy={busy} blender={asking.blender} go="Add and build" no="No, build it from code" onBack={() => setAsking(null)} onNo={() => void go(asking.way, { with: 'code', add: [] })} onYes={(m) => go(asking.way, m)} />}
        {!asking && <WaysToStart given={!!given} busy={busy} none={none || elsewhere} onWall={wall} onPress={(way) => void press(way)} />}
        <p className="soft" role={why ? 'alert' : undefined}>{why || (given ? 'Both make a project in a folder of its own, and your board goes along. Nothing goes to GitHub until you say so.' : 'Claude reads your idea while you write it. Building and planning make a project in a folder of its own, and nothing goes to GitHub until you say so.')}</p>
        {!given && <YourBoards onWall={onWall} onWhy={setWhy} />}
      </section></div></div>
    </main>
  );
}
/** The three ways to go on with an idea. */
function WaysToStart({ given, busy, none, onWall, onPress }: { /** It starts from an ideas board. */ given: boolean; busy: boolean; none: boolean; onWall: () => void; onPress: (way: 'quick' | 'begin') => void }) {
  return (
    <div className="ways">
      {!given && <button className="new" disabled={busy} onClick={onWall}><strong><Icon name="light" />Throw ideas around</strong><span className="soft">Three agents think along and sketch on a wall. You keep what you like.</span></button>}
      <button disabled={none} onClick={() => onPress('quick')}><strong><Icon name="start" />Just build it</strong><span className="soft">You get a first version to try, without questions. {given ? 'It is made from your board.' : 'It can use what you made in other projects.'}</span></button>
      <button disabled={none} onClick={() => onPress('begin')}><strong><Icon name="shape" />Plan it first</strong><span className="soft">A few short questions about your idea, a look you choose, and then the first piece of work.{given ? ' The agent has read your board.' : ''}</span></button>
    </div>
  );
}
/** The boards that wait for a project. */
function YourBoards({ onWall, onWhy }: { onWall: (key: string) => void; onWhy: (why: string) => void }) {
  const [boards, setBoards] = useState<LooseBoard[]>([]);
  useEffect(() => { let here = true; void cairvio.storm.loose().then((l) => { if (here) setBoards(l); }, () => undefined); return () => { here = false; }; }, []);
  if (!boards.length) return null;
  return (
    <div className="boards"><h3>Your ideas boards</h3><ul>{boards.map((b) => (
      <li key={b.key}><button className="open" onClick={() => onWall(b.key)}><strong>{b.title}</strong><span className="soft">{b.ideas ? `${many(b.ideas, 'idea')}${b.kept ? `, you keep ${b.kept}` : ''}` : 'No ideas yet'}</span></button><Remove title={b.title} onYes={() => { void cairvio.storm.away(b.key).then(() => setBoards((l) => l.filter((x) => x.key !== b.key)), (e: unknown) => onWhy(said(e))); }} /></li>
    ))}</ul></div>
  );
}
/** A board is gone for good, so it asks once more. */
function Remove({ title, onYes }: { title: string; onYes: () => void }) {
  const [sure, setSure] = useState(false), yes = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (sure) yes.current?.focus(); }, [sure]);
  return sure ? <span className="sure"><button ref={yes} className="button small" onClick={onYes}>Throw it away</button><button className="button small quiet" onClick={() => setSure(false)}>Keep it</button></span>
    : <button className="tool" aria-label={`Throw away the board “${title}”`} title="Throw it away" onClick={() => setSure(true)}><Icon name="bin" size={15} /></button>;
}

const NOBODY: SessionInfo[] = [], nothing = () => undefined;
/** A project that has no first sentence yet: the page that asks for it, or the wall to throw ideas around on. `at`: the board to open. */
export function NewProject({ at, onBegun }: { at: string; onBegun: (id: string) => void }) {
  const [wall, setWall] = useState<string | null>(isLoose(at) ? at : null), [given, setGiven] = useState<Given | null>(null);
  if (wall) return <Storm key={wall} project={{ path: wall, name: 'New project', cairvio: false }} sessions={NOBODY} onBack={() => { setGiven(null); setWall(null); }} onSession={nothing} onPage={nothing} onDrawing={nothing} onStart={async () => { setGiven(await cairvio.storm.given(wall)); setWall(null); }} />;
  return <Begin key={given?.key ?? 'new'} given={given} onWall={setWall} onBegun={onBegun} />;
}
