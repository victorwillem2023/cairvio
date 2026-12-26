import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CodePlace as Where, Drawing, Feel, Goal, MadeHow, Project, Start as Started, Taste, Version } from '../shared/types';
import { madeWith } from '../shared/ways';
import { HOW_TO_SIGN_IN, needsYou } from '../shared/account';
import { chosen, firstOf, firstsSaid, folderFor, nextQuestion, piecesOf, UNSURE, type Place, type Question } from '../shared/starting';
import { isWeighing, nextBig } from '../shared/choices';
import { answersChanged, briefChanged, storyOf, wordsOf } from '../shared/story';
import { BriefLines } from './Brief';
import { complete, placeFrom, START } from '../shared/places';
import { AskBig, BigGiven } from './Choices';
import { Composer } from './Composer';
import { FromBoard } from './NewProject';
import { GivenAnswers } from './GivenAnswers';
import { Icon, type IconName } from './Icon';
import { PlacePick, useServices } from './Places';
import { Line } from './settings/rows';
import { Along, Say } from './Say';
import { AgainList, AskAgain, LookBack } from './Again';
import { Players } from './Players';
import { ScoutLine, ScoutPage } from './Scout';
import { toChoose } from '../shared/again';
import { Sketching } from './Sketching';
import { Others } from './Others';
import { AskFeel } from './AskFeel';
import { LookBoard, type Wall } from './LookBoard';
import { feelSaid } from '../shared/feel';
import { SignInButton, SignInFirst, Trouble, useAccount } from './SignIn';
import { Easel, said, Sheet } from './Studio';
import { MayAdd } from './Ways';
import { StackMoment } from './StackAdvice';

const { cairvio } = window;

const AT: Record<Place, [x: number, y: number]> = { screens: [10, 34], rules: [262, 34], data: [514, 34], copy: [262, 146], people: [514, 146] };
const [WIDE, TALL] = [196, 58];
/** The parts of an app that isn't there yet. It grows with the answers. */
export function Fits({ s }: { s: Started }) {
  const pieces = piecesOf(s);
  // only what comes in while you look at it lights up
  const known = useRef<Set<string> | null>(null);
  const fresh = pieces.filter((p) => known.current && !known.current.has(`${p.id} ${p.name}`)).map((p) => p.id);
  useEffect(() => { known.current = new Set(pieces.map((p) => `${p.id} ${p.name}`)); });
  const mid = (p: Place): [number, number] => [AT[p][0] + WIDE / 2, AT[p][1] + TALL / 2];
  // the lower row only takes room when there is something in it
  const tall = Math.max(...pieces.map((p) => AT[p.id][1])) + TALL + 22;
  return (
    <svg className="fits" viewBox={`0 ${34 - 22} 720 ${tall - 12}`} role="img" aria-label={pieces.map((p) => `${p.name}: ${p.does}`).join('. ')}>
      <g className="lines">{pieces.flatMap((p) => p.uses.map((u) => {
        const [[x1, y1], [x2, y2]] = [mid(p.id), mid(u)];
        const [from, to] = [x1 + WIDE / 2, x2 - WIDE / 2];
        return <path key={`${p.id} ${u}`} d={x1 === x2 ? `M${x1} ${y1 - TALL / 2}V${y2 + TALL / 2}` : `M${from} ${y1}C${(from + to) / 2} ${y1} ${(from + to) / 2} ${y2} ${to} ${y2}`} />;
      }))}</g>
      {pieces.map((p) => (
        <g key={`${p.id} ${p.name}`} className={fresh.includes(p.id) ? 'fresh' : ''} transform={`translate(${AT[p.id].join(' ')})`}>
          <g><rect width={WIDE} height={TALL} rx="10" /><text x={WIDE / 2} y="25" textAnchor="middle">{p.name}</text><text className="count" x={WIDE / 2} y="43" textAnchor="middle">{p.does}</text></g>
        </g>
      ))}
    </svg>
  );
}

export function TasteCard({ taste }: { taste: Taste }) {
  return (
    <div className="taste">
      <ul aria-label="Colours">{taste.colours.map((c) => <li key={c.name} title={c.name.replaceAll('-', ' ')}><i style={{ background: c.day }} />{c.night && <i style={{ background: c.night }} />}</li>)}</ul>
      <div className="words"><strong>{taste.name}</strong><span className="soft">{taste.idea}</span></div>
    </div>
  );
}

function Moment({ icon, title, side, children }: { icon: IconName; title: string; side?: string; children: ReactNode }) {
  return <li><span className="sign"><Icon name={icon} size={15} /></span><section><h2>{title}{side && <span>{side}</span>}</h2>{children}</section></li>;
}

/** Something the person did, in one quiet line. */
const Quiet = ({ text, onOpen }: { text: string; onOpen?: (() => void) | undefined }) => <li className="quietly">{onOpen ? <button onClick={onOpen}>{text}</button> : <span>{text}</span>}</li>;
/** A question, and what came back on it. */
function Answered({ b, waits, below }: { b: { text: string; answer?: string }; waits: boolean; /** The button to sign in stands under the page already. */ below: boolean }) {
  const signs = needsYou(useAccount()) && b.answer === HOW_TO_SIGN_IN && !below;
  return <li className="asked-for"><div className="you"><p>{b.text}</p></div>{b.answer ? <><p className="answered">{b.answer}</p>{signs && <SignInButton />}</> : !waits && <span className="soft thinking"><span className="spin" />Looking for an answer</span>}</li>;
}
const Changed = ({ list }: { list: { id: string; text: string }[] }) => (list.length ? <ul className="was">{list.map((x) => <li key={x.id}>{x.text}</li>)}</ul> : null);

/** A new project, from its first sentence to its first card, on one line. */
export function Start({ s, project, onSession, onGone, onAgents, onBoard }: { /** Back to the ideas board it started from. */ onBoard?: (key: string) => void; /** To the agents in Settings. */ onAgents: () => void; s: Started; project: Project; onSession: (id: string) => void; onGone: () => void }) {
  const [d, setDrawing] = useState<Drawing | null>(null);
  useEffect(() => {
    if (!s.path || !s.drawing) return;
    let here = true;
    void cairvio.studio.list(s.path).then((l) => { if (here) setDrawing(l.find((x) => x.id === s.drawing) ?? null); });
    const off = cairvio.studio.onChange((x) => { if (x.id === s.drawing) setDrawing(x); });
    return () => { here = false; off(); };
  }, [s.path, s.drawing]);
  // the last step goes away for a moment when something is added to the idea, and what was filled in there stays
  const [place, setPlace] = useState(START);
  const [name, setName] = useState(s.name);
  useEffect(() => { if (s.name) setName((n) => n || s.name); }, [s.name]);
  const [closer, setCloser] = useState<string | null>(null);
  /** The looks stand here by day or by night, as they were last seen up close: a colour changed by night shows only then. */
  const [night, setNight] = useState(() => localStorage.getItem(`night:${s.id}`) === 'yes');
  const see = (to: boolean) => { setNight(to); localStorage.setItem(`night:${s.id}`, to ? 'yes' : 'no'); };
  /** The page about whether it is worth building, and which answer they saw already. */
  const [worth, setWorth] = useState(false);
  const [saw, setSaw] = useState(() => Number(localStorage.getItem(`scouted:${s.id}`)));
  const scouted = s.scout?.found?.at ?? 0;
  useEffect(() => { if (worth && scouted) { localStorage.setItem(`scouted:${s.id}`, String(scouted)); setSaw(scouted); } }, [worth, scouted, s.id]);
  const [why, setWhy] = useState('');
  const run = (what: Promise<unknown>) => { setWhy(''); what.catch((e) => setWhy(said(e))); return what; };

  const asked = nextQuestion(s), builds = toChoose(s).length > 0;
  /** What fits from other projects, and they left out. */
  const [off, setOff] = useState<string[]>([]);
  const big = nextBig(s), weighing = isWeighing(s);
  const pieces = piecesOf(s);
  const look = d ? chosen(s, d) : undefined;
  /** They want to choose another sort of design, with looks there already. */
  const [anew, setAnew] = useState(false);
  /** The board to think about the look on is open. */
  const [wall, setWall] = useState<Wall | null>(null);
  const [feel, setFeel] = useState<Feel>(s.feel ?? { kinds: [] });
  const feeling = !s.done && !s.doing && !s.taste && !asked && !builds && !weighing && !(big && !s.path) && (s.path ? anew : !s.feel);
  // three others of one look stay with that look, up close
  const looks = d?.rounds.filter((r) => r.three && !r.from) ?? [], round = looks.at(-1);
  const drawing = d?.state === 'drawing';
  const story = storyOf(s, d);
  const trouble = why || s.why || (d?.state === 'stopped' && !s.taste && d.why && (look ? `${d.why} Your pick is still there.` : d.why));
  // what is new comes into view by itself; back from a look up close without news, the page is where it was
  const end = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null), left = useRef<{ at: string; top: number } | null>(null);
  const at = [Object.keys(s.answers).length, weighing, big?.id, s.again?.found.length, s.again?.settled, s.path, round?.id, round?.versions.length, drawing, story.length, look?.id, !!s.taste, s.why].join();
  // what went wrong was about the step before
  useEffect(() => setWhy(''), [at]);
  const leave = () => { left.current = { at, top: scroller.current?.scrollTop ?? 0 }; };
  const open = (version: string) => { leave(); setCloser(version); };
  const weigh = () => { leave(); setWhy(''); setWorth(true); };
  useEffect(() => {
    if (closer || worth) return;
    const was = left.current;
    left.current = null;
    if (was && scroller.current) scroller.current.scrollTop = was.top;
    if (was?.at === at) return;
    const t = setTimeout(() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 80);
    return () => clearTimeout(t);
  }, [at, closer, worth]);

  if (wall) return <LookBoard s={s} wall={wall} onBack={() => setWall(null)} onDesign={(ideas) => { setWall(null); setAnew(false); run(cairvio.starting.feel(s.id, { ...feel, ideas })); }} />;
  const pick = (v: Version, mine = v === look) => <button className="button" aria-pressed={mine} disabled={!!s.doing} onClick={() => { if (!mine) run(cairvio.starting.pick(s.id, v.id)); }}>{mine ? 'You picked this' : 'Pick this'}</button>;
  if (d && closer) {
    return <Easel key={closer} d={d} first={closer} night={night} onNight={see} onBack={() => setCloser(null)} onSession={onSession} anytime onUse={(v) => { run(cairvio.starting.pick(s.id, v)); setCloser(null); }} />;
  }
  const onGoal = (g: Goal, anew?: boolean) => { run(cairvio.starting.scout(s.id, g, anew)); }, onStop = () => { run(cairvio.starting.scoutStop(s.id)); };
  if (worth && s.scout?.found) return <ScoutPage s={s} why={why} onBack={() => setWorth(false)} onGoal={onGoal} onStop={onStop} onTwist={(n) => run(cairvio.starting.twist(s.id, n))}
    players={<Players s={s} onRead={() => run(cairvio.starting.players(s.id))} onStop={() => run(cairvio.starting.playersStop(s.id))} onTake={(l, on) => run(cairvio.starting.lesson(s.id, l, on))} />} />;
  return (
    <main className="main">
      <header className="top"><h1>{s.name && s.path ? s.name : 'New project'}</h1>{!s.path && <button className="button quiet" disabled={!!s.doing} onClick={() => { cairvio.starting.drop(s.id).then(onGone, (e) => setWhy(said(e))); }}>Throw it away</button>}</header>
      <div className="scroll" ref={scroller}><div className="column birth">
        {wordsOf(s).map((w, i) => <div key={i} className="you"><p>{w}</p></div>)}
        {s.board && <FromBoard g={s.board} onOpen={onBoard && !s.path && !s.doing ? () => onBoard(s.board!.key) : undefined} />}
        <ol>
          <ScoutLine s={s} onGoal={onGoal} onStop={onStop} onOpen={weigh} />
          <Moment icon="talk" title="A few questions first" side="About you and the app">
            <GivenAnswers s={s} onAnswer={(q, a) => run(cairvio.starting.answer(s.id, q, a))} />
            <Changed list={answersChanged(s)} />
          </Moment>
          {s.brief && <Moment icon="light" title="In short" side={s.path ? 'Kept in your docs' : 'Press a line that isn’t right'}><div className="frame"><BriefLines brief={s.brief} onChange={s.path || s.doing ? undefined : (to) => cairvio.starting.brief(s.id, to)} /></div><Changed list={briefChanged(s)} /></Moment>}
          {s.again && s.again.found.length > 0 && <Moment icon="collection" title={s.again.settled ? 'What it builds on' : 'You already have this'} side={s.path ? 'Kept in your docs' : s.again.settled ? 'From your other projects' : 'Untick what you don’t want here'}><AgainList s={s} off={off} onOff={(k) => setOff((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]))} onOpen={s.path || s.doing ? undefined : () => run(cairvio.starting.again(s.id, null))} onSession={onSession} /></Moment>}
          {!s.path && !s.doing && <LookBack s={s} onLook={() => run(cairvio.starting.lookBack(s.id))} />}
          {pieces.length > 0 && <Moment icon="shape" title="How it fits together" side={s.path ? 'Kept in your docs' : 'Grows with every answer'}><div className="frame"><Fits s={s} /></div></Moment>}
          {pieces.length > 0 && <StackMoment s={s} onStack={(m) => { run(cairvio.starting.stack(s.id, m)); }} />}
          {s.weighed && !weighing && !asked && <Moment icon="fork" title="Big choices" side={s.path ? 'Kept in your docs' : 'Only what is hard to undo later'}><BigGiven s={s} onChange={(c) => run(cairvio.starting.choose(s.id, c, null))} /></Moment>}
          {s.feel && <Moment icon="studio" title="The design you want" side={s.path ? '' : s.feel.ideas ? 'Your design starts from this' : 'Your three looks start from this'}><ul className="given"><li><strong>{feelSaid(s.feel)}</strong>{!s.path && <button className="link" disabled={!!s.doing} aria-label="Change: the design you want" onClick={() => run(cairvio.starting.feel(s.id, null))}>Change</button>}</li></ul></Moment>}
          {s.path && story.map((b) => {
            if (b.kind === 'said') return <li key={b.id} className="asked-for"><div className="you"><p>{b.text}</p></div>{b.lost && <span className="soft">{b.lost}</span>}</li>;
            if (b.kind === 'question') return <Answered key={b.id} b={b} waits={!!s.why} below={!!trouble} />;
            if (b.kind === 'did') return <Quiet key={b.id} text={b.text} onOpen={b.open && !s.taste ? () => open(b.open!) : undefined} />;
            const now = drawing && b.round === d?.rounds.at(-1);
            if (b.kind === 'looks') return (
              <Moment key={b.id} icon="studio" title={b.round.one ? 'Your design' : b.nth ? 'Three other looks' : 'Three looks'} side={b.round.one ? 'Made of what you kept on the board' : 'The same screen each time'}>
                <ul className="versions">{(b.round.one ? ['A'] : ['A', 'B', 'C']).map((letter) => {
                  const v = b.round.versions.find((x) => x.letter === letter);
                  if (!v || !d) return <NoLook key={letter} drawing={now} why={b.round.missing} />;
                  const mine = v === look;
                  return (
                    <li key={letter} className={mine ? 'mine' : ''}>
                      <button onClick={() => open(v.id)} disabled={!!s.taste} aria-label={`Look at ${v.name} up close`}><Sheet d={d} v={v} dark={night} /><span className="words"><strong>{v.name}</strong><span className="soft">{v.idea}</span></span></button>
                      {!s.taste && pick(v, mine)}
                    </li>
                  );
                })}</ul>
              </Moment>
            );
            const v = b.round.versions[0], from = d?.rounds.flatMap((x) => x.versions).find((x) => x.id === b.round.from);
            return d && (v || now) && (
              <Moment key={b.id} icon="change" title={from ? `${from.name}, ${b.round.better ? 'made better' : 'changed'}` : 'Changed'} side={b.round.better && now ? 'Your pick was a rough draft. You can stop this at any time' : v && !s.taste ? 'Click it to see it up close' : ''}>
                <ul className="said-so"><li><button disabled={!v || !!s.taste} onClick={() => v && open(v.id)}><span className="face">{v ? <Sheet d={d} v={v} dark={night} /> : <Sketching />}</span><span className="words"><strong>{v?.name ?? from?.name}</strong><span className="soft">{v ? v.idea : d.doing ?? 'Starting'}</span></span></button>{v && !s.taste && pick(v)}</li></ul>
              </Moment>
            );
          })}
          {drawing && !d.rounds.length && <Moment icon="studio" title={s.feel?.ideas ? 'Your design' : 'Three looks'} side={s.feel?.ideas ? 'Made of what you kept on the board' : 'The same screen each time'}><ul className="versions">{(s.feel?.ideas ? ['A'] : ['A', 'B', 'C']).map((l) => <li key={l} className="waiting" style={{ aspectRatio: '1.6 / .755' }}><Sketching /></li>)}</ul></Moment>}
          {d && look && !s.taste && <Moment icon="app" title="Your first screen" side={look.name}><button className="look-of" onClick={() => open(look.id)} aria-label="Look at it up close"><Sheet d={d} v={look} dark={night} /></button></Moment>}
          {s.taste && <Moment icon="light" title="Your taste" side="Every new screen starts from this"><div className="frame"><TasteCard taste={s.taste} /></div></Moment>}
          {s.taste && d && look && <Moment icon="app" title="Your first screen" side={look.name}><div className="look-of"><Sheet d={d} v={look} dark={night} /></div></Moment>}
          {s.taste && s.cards && (
            <Moment icon="board" title="The first cards" side="In order. Each one gives you something to try">
              <ol className="firsts">{s.cards.map((c, i) => <li key={c.title}><button disabled={Boolean(s.done && !c.session)} className={`card ${i ? '' : 'start'}`} onClick={() => { if (c.session && s.done) { onSession(c.session); return; } cairvio.starting.build(s.id, i).then(onSession, (e) => setWhy(said(e))); }}>{!i && !s.done && <span className="why">Start here</span>}<strong>{c.title}</strong><span className="soft">{c.what}</span><span className="meta"><span className="tag">{c.size}</span>{!(s.done && !c.session) && <span className={i ? 'go dim' : 'go'}>{s.done ? 'Open' : 'Start'}</span>}</span></button></li>)}</ol>
            </Moment>
          )}
        </ol>
        <div ref={end} />
      </div></div>
      <footer className="dock"><div className="column">
        {!s.path && <SignInFirst />}
        {trouble && <Trouble role="status" why={trouble} onAgain={s.path ? () => void run(cairvio.starting.redo(s.id)) : undefined} />}
        {scouted > saw && !s.scout?.busy && !s.done && <p className="notice" role="status">The look at what exists already is ready. <button className="link" onClick={weigh}>See it</button></p>}
        {s.done ? null : s.doing ? <p className="thinking soft"><span className="spin" />{s.doing}</p>
          : asked ? <Ask key={asked.id} s={s} q={asked} onAnswer={(a) => run(cairvio.starting.answer(s.id, asked.id, a))} />
          : builds ? <AskAgain s={s} off={off} onAnswer={(keys) => run(cairvio.starting.again(s.id, keys))} />
          : weighing ? <p className="thinking soft"><span className="spin" /><span className="grow">Looking for choices that are hard to undo later</span><button className="button" onClick={() => run(cairvio.starting.unweighed(s.id))}>Skip this</button></p>
          : big && !s.path ? <AskBig key={big.id} s={s} b={big} onAnswer={(a) => run(cairvio.starting.choose(s.id, big.id, a))} />
          : feeling ? <AskFeel s={s} draft={feel} onDraft={setFeel} drawn={!!round} onBack={s.path ? () => setAnew(false) : undefined} onBoard={() => run(cairvio.storm.lookBoard(s.id).then(setWall))} onAnswer={(f) => { setAnew(false); run(cairvio.starting.feel(s.id, f)); }} />
          : !s.path ? <Make s={s} place={place} setPlace={setPlace} name={name} setName={setName} onMake={(as, at, made) => run(cairvio.starting.make(s.id, as, at, made))} />
          : drawing && look && round && !s.taste ? <div className="ask"><div className="words"><strong>Go on with “{look.name}”?</strong><span className="soft">{d.rounds.at(-1) === round ? `${d.doing ?? 'The others are still being drawn'}. Going on stops that, or wait and compare.` : `${d.doing ?? 'Your pick is still being drawn better'}. This can take ten minutes. Going on stops that and takes it as it is now.`}</span></div><div className="choices">{d.rounds.at(-1) !== round && <button className="button" onClick={() => run(cairvio.studio.stop(d.id))}>Stop</button>}<button className="button main" onClick={() => run(cairvio.starting.agree(s.id))}>Yes, plan the first cards</button></div></div>
          : drawing ? <p className="thinking soft"><span className="spin" /><span className="grow">{d.doing ?? 'Starting'}. {d.rounds.at(-1)?.better ? 'This can take ten minutes.' : s.picked ? 'You can already look at your pick up close.' : round?.versions.length ? 'You can already pick one.' : 'This takes ten to twenty minutes.'}</span><button className="button" onClick={() => run(cairvio.studio.stop(d.id))}>Stop</button></p>
          : s.taste ? <p className="soft center">Your project is ready. Press the first card to start building.</p>
          : look ? <div className="ask"><div className="words"><strong>Is this the start you want?</strong><span className="soft">Click the screen to change something in it first.</span></div><div className="choices"><button className="button quiet" onClick={() => setAnew(true)}>Another sort of design</button><Others label={round?.one ? 'Another version' : 'Three other looks'} onOthers={(w) => run(cairvio.starting.looks(s.id, w))} /><button className="button main" onClick={() => run(cairvio.starting.agree(s.id))}>Yes, plan the first cards</button></div></div>
          : <div className="ask"><div className="words"><strong>{round?.one ? 'Is this what you had in mind?' : round ? 'Which look fits?' : 'The looks aren’t drawn yet'}</strong><span className="soft">{round?.one ? 'Click it to see it up close.' : round ? 'Click one to see it up close.' : 'Draw them again when you are ready.'}</span></div>{round ? <div className="choices"><button className="button quiet" onClick={() => setAnew(true)}>Another sort of design</button><Others label={round?.one ? 'Another version' : 'Three other looks'} onOthers={(w) => run(cairvio.starting.looks(s.id, w))} /></div> : <button className="button" onClick={() => run(cairvio.starting.looks(s.id))}>{s.feel?.ideas ? 'Draw your design' : 'Draw three looks'}</button>}</div>}
        {s.taste ? <Say project={project} onOpen={onSession} onAgents={onAgents} /> : asked?.id !== 'first' && !asked?.id.startsWith('own:') && !feeling && !(big && !s.path) && <Along s={s} />}
      </div></footer>
    </main>
  );
}

/** The place of a look that isn't there: it still comes, or it says why it didn't. */
function NoLook({ drawing, why }: { drawing: boolean; why: string | undefined }) {
  if (!drawing && !why) return null;
  return <li className="waiting" style={{ aspectRatio: '1.6 / .755' }}>{drawing ? <Sketching /> : <span className="soft missing-look">This look didn’t come. {why}</span>}</li>;
}

function Ask({ s, q, onAnswer }: { s: Started; q: Question; onAnswer: (a: string) => unknown }) {
  const first = q.id === 'first', own = q.id.startsWith('own:');
  const [picked, setPicked] = useState<string[]>([]);
  const choices: [string, string][] = first ? (s.wishes ?? []).map((w) => [w.label, w.label]) : q.choices;
  // a suggestion that made place for another isn't picked anymore
  const mine = choices.map(([key]) => key).filter((key) => picked.includes(key));
  const tick = (key: string) => setPicked((l) => (l.includes(key) ? l.filter((x) => x !== key) : [...l, key]));
  return (
    <div className="ask tall">
      <div className="words"><strong>{q.ask}</strong><span className="soft">{q.why}</span></div>
      {first && !s.wishes && <p className="thinking soft"><span className="spin" />Thinking along with you</p>}
      <div className="choices four">{choices.map(([key, label]) => <button key={key} className="button" aria-pressed={first ? mine.includes(key) : undefined} onClick={() => (first ? tick(key) : onAnswer(key))}>{label}</button>)}{(!first || choices.length > 0) && <button className="button quiet" onClick={() => onAnswer(UNSURE)}>Not sure</button>}</div>
      {first && mine.length > 0 && <div className="choices"><button className="button main" onClick={() => onAnswer(firstsSaid(mine))}>{mine.length > 1 ? `Start with these ${mine.length}` : 'Start with this'}</button></div>}
      {first && <Composer placeholder={mine.length ? 'Add something in your own words' : choices.length ? 'Or say it in your own words' : 'Say it in your own words'} onSend={(t) => onAnswer(firstsSaid([...mine, t]))} />}
      {own && <Composer placeholder="Or say it in your own words" onSend={onAnswer} />}
    </div>
  );
}

function Make({ s, place, setPlace, name, setName, onMake }: { s: Started; place: typeof START; setPlace: (p: typeof START) => void; name: string; setName: (n: string) => void; onMake: (name: string, place: Where, made?: MadeHow) => Promise<unknown> }) {
  const services = useServices();
  const [parent, setParent] = useState(''), [asking, setAsking] = useState(false);
  useEffect(() => { void cairvio.starting.where(false).then(setParent); }, []);
  const folder = folderFor(name), same = place.at === START.at && place.cards === START.cards;
  // an address that isn't filled in yet keeps its questions in view
  const [places, setPlaces] = useState(!complete(place));
  if (asking) return <MayAdd blender={false} go="Add and make it" no="No, make it from code" onBack={() => setAsking(false)} onNo={() => { setAsking(false); void onMake(name, placeFrom(place), { with: 'code', add: [] }).catch(() => undefined); }} onYes={async (m) => { setAsking(false); await onMake(name, placeFrom(place), m).catch(() => undefined); }} />;
  return (
    <form className="ask tall" onSubmit={(e) => { e.preventDefault(); if (!folder || !complete(place)) return; if (madeWith(s) === 'godot' && !s.made) setAsking(true); else void onMake(name, placeFrom(place)).catch(() => undefined); }}>
      <div className="words"><strong>Is this how it fits together?</strong><span className="soft">Yes makes the project with Cairvio in a folder of its own and saves it once in git. Then you get {s.feel?.ideas ? 'your design for' : 'three looks for'} the first screen.</span></div>
      <ul className="lines codeplace">
        <Line name="Folder" about={!folder ? 'It is called after your project.' : <span title={parent}>{[parent.split(/[\\/]/).filter(Boolean).at(-1), folder].filter(Boolean).join(' / ')}</span>}><button type="button" className="button small" onClick={() => void cairvio.starting.where(true).then(setParent)}>Change folder</button></Line>
        {!places && <Line name="Code and cards" about={same ? 'Both stay on this computer. Nothing is sent, and you need no account.' : `Your code goes to ${services.find((x) => x.value === place.at)?.name ?? 'an address of your own'}, your cards ${place.cards === 'github' ? 'to GitHub' : 'stay on this computer'}.`}><button type="button" className="button small" onClick={() => setPlaces(true)}>Change</button></Line>}
      </ul>
      {places && <PlacePick services={services} picked={place} onPick={setPlace} />}
      <div className="naming">
        <label>Name <input value={name} maxLength={40} placeholder="What do you call it?" onChange={(e) => setName(e.target.value)} /></label>
        <span className="soft name">{name.trim() && !folder ? 'Add a letter from a to z or a number, for the name of its folder' : ''}</span>
        <button className="button main" disabled={!folder || !complete(place)}>Yes, make it</button>
      </div>
    </form>
  );
}
