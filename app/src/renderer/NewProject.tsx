import { useEffect, useRef, useState } from 'react';
import { isLoose, type Given, type LooseBoard } from '../shared/storm';
import type { SessionInfo } from '../shared/types';
import { Composer, hasUnsent, keepUnsent } from './Composer';
import { Icon } from './Icon';
import { SignInFirst } from './SignIn';
import { said } from './Studio';
import { Storm } from './Storm';
import { Art } from './WallCard';
import { HowItStarts, MayAdd, wayNow, type Picked } from './Ways';
import type { MadeHow } from '../shared/types';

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

/** The first sentence about a new project, and the ways to start it. `board`: the ideas board it starts from. */
function Begin({ given, onWall, onBegun }: { given: Given | null; onWall: (key: string) => void; onBegun: (id: string) => void }) {
  const [why, setWhy] = useState(''), [words, setWords] = useState(''), [busy, setBusy] = useState(false);
  const [boards, setBoards] = useState<LooseBoard[]>([]);
  useEffect(() => { let here = true; void cairvio.storm.loose().then((l) => { if (here) setBoards(l); }, () => undefined); return () => { here = false; }; }, []);
  const run = (what: () => Promise<void>) => { setBusy(true); setWhy(''); return what().catch((e: unknown) => { setWhy(said(e)); setBusy(false); }); };
  /** The words changed here wait in the box while the person looks at the board again. */
  const box = given && `begin ${given.key}`;
  const [pick, setPick] = useState<Picked | null>(null);
  /** What they pressed, while it waits for the one question about adding something. */
  const [asking, setAsking] = useState<'quick' | 'begin' | null>(null);
  const by = given?.start ? null : wayNow(words, pick), elsewhere = by === 'unity' || by === 'unreal';
  const press = (way: 'quick' | 'begin') => { if (by === 'godot' || by === 'blender') setAsking(way); else void go(way, by === 'code' ? { with: 'code', add: [] } : undefined); };
  const go = (way: 'quick' | 'begin', made?: MadeHow) => run(async () => {
    const there = way === 'begin' ? given?.start?.id : undefined;
    if (there) await cairvio.starting.board(there, words);
    const id = there ?? await cairvio.starting[way](words, given?.key, made);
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
        {!given?.start && !asking && <HowItStarts words={words} pick={pick} onPick={setPick} />}
        {asking && <MayAdd busy={busy} blender={by === 'blender'} go="Add and build" no="No, build it from code" onBack={() => setAsking(null)} onNo={() => void go(asking, { with: 'code', add: [] })} onYes={(m) => go(asking, m)} />}
        {!asking && <div className="ways">
          {!given && <button className="new" disabled={busy} onClick={wall}><strong><Icon name="light" />Throw ideas around</strong><span className="soft">Three agents think along and sketch on a wall. You keep what you like.</span></button>}
          <button disabled={none || elsewhere} onClick={() => press('quick')}><strong><Icon name="start" />Just build it</strong><span className="soft">You get a first version to try, without questions. {given ? 'It is made from your board.' : 'It can use what you made in other projects.'}</span></button>
          <button disabled={none || elsewhere} onClick={() => press('begin')}><strong><Icon name="shape" />Plan it first</strong><span className="soft">Four short questions, a look you choose, and then the first piece of work.{given ? ' The agent has read your board.' : ''}</span></button>
        </div>}
        <p className="soft" role={why ? 'alert' : undefined}>{why || (given ? 'Both make a project in a folder of its own, and your board goes along. Nothing goes to GitHub until you say so.' : 'Building and planning make a project in a folder of its own. Nothing goes to GitHub until you say so.')}</p>
        {!given && boards.length > 0 && <div className="boards"><h3>Your ideas boards</h3><ul>{boards.map((b) => (
          <li key={b.key}><button className="open" onClick={() => onWall(b.key)}><strong>{b.title}</strong><span className="soft">{b.ideas ? `${many(b.ideas, 'idea')}${b.kept ? `, you keep ${b.kept}` : ''}` : 'No ideas yet'}</span></button><Remove title={b.title} onYes={() => { void cairvio.storm.away(b.key).then(() => setBoards((l) => l.filter((x) => x.key !== b.key)), (e: unknown) => setWhy(said(e))); }} /></li>
        ))}</ul></div>}
      </section></div></div>
    </main>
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
