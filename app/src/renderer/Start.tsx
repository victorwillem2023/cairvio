import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Drawing, Project, Start as Started, Taste } from '../shared/types';
import { chosen, firstOf, folderFor, nextQuestion, piecesOf, QUESTIONS, said as saidTo, UNSURE, type Place } from '../shared/starting';
import { Composer } from './Composer';
import { Icon, type IconName } from './Icon';
import { Say } from './Say';
import { Easel, said, Sheet } from './Studio';

const { cairvio } = window;

/** The first sentence about a new project. */
export function Begin({ onBegun }: { onBegun: (id: string) => void }) {
  const [why, setWhy] = useState('');
  return (
    <main className="main">
      <header className="top"><h1>New project</h1></header>
      <div className="scroll"><div className="column"><section className="begin">
        <h2>What do you want to make?</h2>
        <Composer placeholder="I want an app that plans our dinners for the week" onSend={(t) => { cairvio.starting.begin(t).then(onBegun, (e) => setWhy(said(e))); }} />
        <p className="soft">{why || 'One sentence is enough. Four short questions follow, and nothing is made until you say yes.'}</p>
      </section></div></div>
    </main>
  );
}

const AT: Record<Place, [x: number, y: number]> = { screens: [10, 34], rules: [262, 34], data: [514, 34], copy: [262, 146], people: [514, 146] };
const [WIDE, TALL] = [196, 58];
/** The parts of an app that isn't there yet. It grows with the answers. */
export function Fits({ s }: { s: Started }) {
  const pieces = piecesOf(s);
  const known = useRef(new Set<string>());
  const fresh = pieces.filter((p) => !known.current.has(`${p.id} ${p.name}`)).map((p) => p.id);
  useEffect(() => { known.current = new Set(pieces.map((p) => `${p.id} ${p.name}`)); });
  const mid = (p: Place): [number, number] => [AT[p][0] + WIDE / 2, AT[p][1] + TALL / 2];
  return (
    <svg className="fits" viewBox="0 0 720 226" role="img" aria-label={pieces.map((p) => `${p.name}: ${p.does}`).join('. ')}>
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

/** A new project, from its first sentence to its first card, on one line. */
export function Start({ s, project, onSession, onGone }: { s: Started; project: Project; onSession: (id: string) => void; onGone: () => void }) {
  const [d, setDrawing] = useState<Drawing | null>(null);
  useEffect(() => {
    if (!s.path || !s.drawing) return;
    let here = true;
    void cairvio.studio.list(s.path).then((l) => { if (here) setDrawing(l.find((x) => x.id === s.drawing) ?? null); });
    const off = cairvio.studio.onChange((x) => { if (x.id === s.drawing) setDrawing(x); });
    return () => { here = false; off(); };
  }, [s.path, s.drawing]);
  const [closer, setCloser] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const run = (what: Promise<unknown>) => { setWhy(''); what.catch((e) => setWhy(said(e))); };

  const say = async (text: string) => { setWhy(''); try { await cairvio.starting.say(s.id, text); } catch (e) { setWhy(said(e)); throw e; } };

  const asked = nextQuestion(s);
  const pieces = piecesOf(s);
  const look = d ? chosen(s, d) : undefined;
  const round = d?.rounds.filter((r) => r.three).at(-1);
  const drawing = d?.state === 'drawing';
  // what is new comes into view by itself
  const end = useRef<HTMLDivElement>(null);
  const at = [Object.keys(s.answers).length, s.path, round?.id, look?.id, !!s.taste, s.why].join();
  useEffect(() => { const t = setTimeout(() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 80); return () => clearTimeout(t); }, [at]);

  if (d && closer) {
    return <Easel key={closer} d={d} first={closer} onBack={() => setCloser(null)} onSession={onSession} onUse={(v) => { run(cairvio.starting.pick(s.id, v)); setCloser(null); }} />;
  }
  return (
    <main className="main">
      <header className="top"><h1>{s.name && s.path ? s.name : 'New project'}</h1>{!s.path && <button className="button quiet" disabled={!!s.doing} onClick={() => { cairvio.starting.drop(s.id).then(onGone, (e) => setWhy(said(e))); }}>Throw it away</button>}</header>
      <div className="scroll"><div className="column birth">
        <div className="you"><p>{s.words}</p></div>
        <ol>
          <Moment icon="talk" title="A few questions first" side="About you and the app, never about technology">
            {Object.keys(s.answers).length > 0 && (
              <ul className="given">{QUESTIONS.filter((q) => s.answers[q.id] !== undefined).map((q) => (
                <li key={q.id}><span className="soft">{q.ask}</span><strong>{q.id === 'first' && s.answers.first === UNSURE ? `Not sure yet, so: ${firstOf(s)}` : saidTo(s, q.id)}</strong>{!s.path && <button className="link" disabled={!!s.doing} aria-label={`Change: ${q.ask}`} onClick={() => run(cairvio.starting.answer(s.id, q.id, null))}>Change</button>}</li>
              ))}</ul>
            )}
          </Moment>
          {pieces.length > 0 && <Moment icon="shape" title="How it fits together" side={s.path ? 'Kept in your docs' : 'Grows with every answer'}><div className="frame"><Fits s={s} /></div></Moment>}
          {s.path && (round || drawing) && (
            <Moment icon="studio" title={(d?.rounds.filter((r) => r.three).length ?? 0) > 1 ? 'Three other looks' : 'Three looks'} side="The same screen each time">
              <ul className="versions">{['A', 'B', 'C'].map((letter) => {
                const v = round?.versions.find((x) => x.letter === letter);
                if (!v || !d) return drawing && <li key={letter} className="waiting" style={{ aspectRatio: '1.6 / .755' }}><span className="spin" /></li>;
                const mine = s.picked && d.rounds.some((r) => r.versions.some((x) => x.id === s.picked!.version)) && s.picked.version === v.id;
                return (
                  <li key={letter} className={mine ? 'mine' : ''}>
                    <button onClick={() => setCloser(v.id)} disabled={!!s.taste} aria-label={`Look at ${v.name} up close`}><Sheet d={d} v={v} /><span className="words"><strong>{v.name}</strong><span className="soft">{v.idea}</span></span></button>
                    {!s.taste && <button className="button" aria-pressed={mine} disabled={!!s.doing} onClick={() => run(cairvio.starting.pick(s.id, v.id))}>{mine ? 'You picked this' : 'Pick this'}</button>}
                  </li>
                );
              })}</ul>
            </Moment>
          )}
          {d && look && !s.taste && <Moment icon="app" title="Your first screen" side={look.name}><button className="look-of" onClick={() => setCloser(look.id)} aria-label="Look at it up close"><Sheet d={d} v={look} /></button></Moment>}
          {s.taste && <Moment icon="light" title="Your taste" side="Every new screen starts from this"><div className="frame"><TasteCard taste={s.taste} /></div></Moment>}
          {s.taste && d && look && <Moment icon="app" title="Your first screen" side={look.name}><div className="look-of"><Sheet d={d} v={look} /></div></Moment>}
          {s.taste && s.cards && (
            <Moment icon="board" title="The first cards" side="In order. Each one gives you something to try">
              <ol className="firsts">{s.cards.map((c, i) => <li key={c.title}><button className={`card ${i ? '' : 'start'}`} onClick={() => { cairvio.starting.build(s.id, i).then(onSession, (e) => setWhy(said(e))); }}>{!i && <span className="why">Start here</span>}<strong>{c.title}</strong><span className="soft">{c.what}</span><span className="meta"><span className="tag">{c.size}</span><span className={i ? 'go dim' : 'go'}>Start</span></span></button></li>)}</ol>
            </Moment>
          )}
        </ol>
        <div ref={end} />
      </div></div>
      <footer className="dock"><div className="column">
        {(why || s.why || (d?.state === 'stopped' && d.why)) && <p className="notice" role="status">{why || s.why || d?.why}</p>}
        {s.doing ? <p className="thinking soft"><span className="spin" />{s.doing}</p>
          : asked ? <Ask key={asked.id} s={s} q={asked} onAnswer={(a) => run(cairvio.starting.answer(s.id, asked.id, a))} />
          : !s.path ? <Make s={s} onMake={(name) => run(cairvio.starting.make(s.id, name))} />
          : drawing ? <p className="thinking soft"><span className="spin" /><span className="grow">{d.doing ?? 'Starting'}. {s.picked ? 'You can already look at your pick up close.' : round?.versions.length ? 'You can already pick one.' : 'This takes a few minutes.'}</span><button className="button" onClick={() => run(cairvio.studio.stop(d.id))}>Stop</button></p>
          : s.taste ? <p className="soft center">Your project is ready. Press the first card to start building.</p>
          : look ? <div className="ask"><div className="words"><strong>Is this the start you want?</strong><span className="soft">Click the screen to change something in it first.</span></div><div className="choices"><button className="button" onClick={() => run(cairvio.starting.looks(s.id))}>Three other looks</button><button className="button main" onClick={() => run(cairvio.starting.agree(s.id))}>Yes, plan the first cards</button></div></div>
          : <div className="ask"><div className="words"><strong>{round ? 'Which look fits?' : 'The looks aren’t drawn yet'}</strong><span className="soft">{round ? 'Click one to see it up close.' : 'Draw them again when you are ready.'}</span></div><button className="button" onClick={() => run(cairvio.starting.looks(s.id))}>{round ? 'Three other looks' : 'Draw three looks'}</button></div>}
        {s.taste ? <Say project={project} onOpen={onSession} /> : asked?.id !== 'first' && <Composer placeholder={!s.path ? 'Add something about your idea' : look ? 'Say what should change in this look' : 'Say what the looks should be like'} onSend={say} />}
      </div></footer>
    </main>
  );
}

function Ask({ s, q, onAnswer }: { s: Started; q: (typeof QUESTIONS)[number]; onAnswer: (a: string) => void }) {
  const first = q.id === 'first';
  const choices: [string, string][] = first ? (s.wishes ?? []).map((w) => [w.label, w.label]) : q.choices;
  return (
    <div className="ask tall">
      <div className="words"><strong>{q.ask}</strong><span className="soft">{q.why}</span></div>
      {first && !s.wishes && <p className="thinking soft"><span className="spin" />Thinking along with you</p>}
      <div className="choices four">{choices.map(([key, label]) => <button key={key} className="button" onClick={() => onAnswer(key)}>{label}</button>)}{(!first || choices.length > 0) && <button className="button quiet" onClick={() => onAnswer(UNSURE)}>Not sure</button>}</div>
      {first && <Composer placeholder={choices.length ? 'Or say it in your own words' : 'Say it in your own words'} onSend={onAnswer} />}
    </div>
  );
}

function Make({ s, onMake }: { s: Started; onMake: (name: string) => void }) {
  const [name, setName] = useState(s.name);
  useEffect(() => { if (s.name) setName((n) => n || s.name); }, [s.name]);
  const [parent, setParent] = useState('');
  useEffect(() => { void cairvio.starting.where(false).then(setParent); }, []);
  const folder = folderFor(name);
  return (
    <form className="ask tall" onSubmit={(e) => { e.preventDefault(); if (folder) onMake(name); }}>
      <div className="words"><strong>Is this how it fits together?</strong><span className="soft">Yes makes the project with Cairvio in a folder of its own and saves it once in git, on this computer only. Then you get three looks for the first screen.</span></div>
      <div className="naming">
        <label>Name <input value={name} maxLength={40} placeholder="What do you call it?" onChange={(e) => setName(e.target.value)} /></label>
        <span className="soft name" title={parent}>{parent && folder ? `in ${parent.split(/[\\/]/).filter(Boolean).at(-1)}, as ${folder}` : ''}</span>
        <button type="button" className="link" onClick={() => void cairvio.starting.where(true).then(setParent)}>Other place</button>
        <button className="button main" disabled={!folder}>Yes, make it</button>
      </div>
    </form>
  );
}
