import { useEffect, useState, type ReactNode } from 'react';
import { CodeAtlas } from '../shared/code-map';
import type { CodeAt, Idea, IdeaStep, Ideas as All, Project } from '../shared/types';
import { Choice } from './Choice';
import { CodeMap, type CodeSpot } from './CodeMap';
import { Flow, LOOK } from './Flow';
import { Icon } from './Icon';
import { still, useZoom } from './zoom';

const { cairvio } = window;
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/** Which arrows may be drawn. When nobody could look, none of them. */
const checked = (i: Idea): (boolean | null)[] => i.sure ?? i.steps.slice(1).map(() => null);

/** Where the person is: in one idea, at one of its steps, and `near` when that step fills the page with its code. `led`: they chose this step, so it doesn't play by itself. */
interface Spot { idea: string; step: number; near: boolean; led: boolean }

/** What the map says about the ideas, and what a press there does. Until the ones that were read before are here, it asks for nothing. */
function askOf(all: All | null, busy: boolean, why: string, read: () => void): { asking?: string; ask?: string; onAsk?: () => void } {
  if (!all) return { asking: 'Looking up what it does for people.' };
  if (busy) return { asking: 'Reading what it does for people. This takes a few minutes.' };
  if (why) return { asking: why, ask: 'Try again', onAsk: read };
  if (!all.ideas.length) return { asking: 'What it does for people isn’t on the map yet. Reading that uses a little of your plan.', ask: 'Show it', onAsk: read };
  return all.ideas.some((i) => i.old) ? { asking: 'Some code changed since these were read. Reading them again uses a little of your plan.', ask: 'Read again', onAsk: read } : {};
}

/** The map of a project's code. Null while it is being read, 'none' when there is no code to draw. */
function useCodeMap(path: string): CodeAtlas | 'none' | null {
  const [ground, setGround] = useState<CodeAtlas | 'none' | null>(null);
  useEffect(() => {
    let here = true;
    cairvio.codeMap.get(path).then((m) => { if (here) setGround(m.places.some((p) => p.file) || m.repos.some((r) => r.unread) ? new CodeAtlas(m) : 'none'); }, () => { if (here) setGround('none'); });
    return () => { here = false; };
  }, [path]);
  return ground;
}

/** How the app works: the map of everything it is made of, and what it does for people as rows of steps. You come closer from one thing it does to one step with its code. */
export function Ideas({ project, from, onSession, onPage, onBack }: { project: Project; /** The part of the code the map opens at. */ from?: CodeSpot; onBack: () => void; onSession: (id: string) => void; onPage: (path: string) => void }) {
  const [all, setAll] = useState<All | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const ground = useCodeMap(project.path);
  const [busy, setBusy] = useState(false);
  const [listed, setListed] = useState(false);
  const [why, setWhy] = useState('');
  const read = () => {
    setBusy(true);
    setWhy('');
    return cairvio.ideas.read(project.path).then(setAll, () => setWhy('That didn’t work this time. You can try again.')).finally(() => setBusy(false));
  };
  useEffect(() => {
    let here = true;
    // a reading that started before this page was opened goes on, and this waits for the same one
    cairvio.ideas.list(project.path).then((a) => { if (!here) return; setAll(a); if (a.reading) void read(); }, () => { if (here) { setAll({ ideas: [], written: [] }); setWhy('Cairvio couldn’t read this project.'); } });
    return () => { here = false; };
  }, [project.path]);

  const ideas = all?.ideas ?? [];
  const idea = ideas.find((i) => i.name === spot?.idea);
  const at = Math.min(spot?.step ?? 0, (idea?.steps.length ?? 1) - 1);
  const near = Boolean(idea && spot?.near);
  const map = !listed && ground !== 'none';
  const onMap = map && !idea;
  const open = (name: string) => setSpot({ idea: name, step: 0, near: false, led: false });
  const goTo = (step: number, close: boolean) => setSpot((s) => s && { ...s, step, near: close, led: true });
  const out = near ? () => goTo(at, false) : idea ? () => setSpot(null) : null;
  const into = near ? null : idea ? (to: string) => goTo(Number(to), true) : (to: string) => open(to);
  const room = useZoom<HTMLDivElement>({ key: `${idea?.name ?? ''} ${near}`, deep: near ? 2 : idea ? 1 : 0 }, into, out);

  let title = 'How it works', back = 'Back to the project', wide = 'column wide', inside: ReactNode = null;
  if (idea) {
    [title, back, wide] = [idea.name, near ? `Back to ${idea.name}` : map ? 'Back to the map' : 'Back to what it does', 'column idea'];
    inside = <One key={idea.name} project={project.path} idea={idea} at={at} play={!spot?.led} away={near} onAt={(step) => setSpot((s) => s && { ...s, step })} onNear={(i) => goTo(i, true)} onAll={setAll} onSession={onSession} onPage={onPage} />;
  } else if (all) inside = (
    <>
      {why && <p className="notice">{why}</p>}
      {ideas.some((i) => i.old) && !busy && <p className="soft moved-on"><Icon name="clock" size={14} />Some code changed since. Read it again when you want the newest pictures.</p>}
      {!ideas.length && (
        <section className="unread">
          <Flow steps={[{ who: 'You', kind: 'you', say: '' }, { who: 'Your screens', kind: 'screen', say: '' }, { who: 'Your rules', kind: 'rule', say: '' }, { who: 'What comes out', kind: 'result', say: '' }]} />
          <h2>See the ideas in your app</h2>
          <button className="button main" disabled={busy} onClick={read}>{busy && <span className="spin" />}{busy ? 'Reading your code' : 'Draw them'}</button>
          <span className="soft">{busy ? 'This takes a few minutes. You can go on with something else.' : 'Takes a few minutes and a little of your plan.'}</span>
        </section>
      )}
      {ideas.length > 0 && <ul className="ideas">{ideas.map((i) => (
        <li key={i.name}><button data-zoom={i.name} onClick={() => open(i.name)}>
          <Flow steps={i.steps} sure={checked(i)} />
          <strong>{i.name}{i.old && <span className="amber" title="The code changed since this was drawn"><Icon name="clock" size={14} /><span className="unseen">The code changed since</span></span>}</strong>
          <span className="soft">{i.idea}</span>
        </button></li>
      ))}</ul>}
      {!ideas.length && all.written.length > 0 && <section className="written">
        <h2>Choices you wrote down</h2>
        <ul>{all.written.slice(-12).map((w) => <li key={w.path}><button className="tag" onClick={() => onPage(w.path)}><Icon name="docs" size={13} />{w.title}</button></li>)}</ul>
      </section>}
    </>
  );
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label={back} title={back} onClick={out ?? onBack}><Icon name="back" /></button><h1 className={idea ? 'grow' : undefined}>{title}</h1>
        {!idea && ground !== 'none' && <div className="switch" role="group" aria-label="Show">{([[false, 'Map'], [true, 'What it does']] as const).map(([l, label]) => <button key={label} aria-pressed={listed === l} onClick={() => setListed(l)}>{label}</button>)}</div>}
        {!idea && !onMap && all?.at && <span className="soft when">{busy ? <><span className="spin" />Reading the code again</> : `Read on ${day(all.at)}`}</span>}
        {!idea && !onMap && all?.at && <button className="button quiet" aria-label="Read again" title="Read the code again. Uses a little of your plan." disabled={busy} onClick={read}><Icon name="reload" size={14} /><span className="long">Read again</span></button>}
      </header>
      {map && !ground && !idea && <p className="thinking soft reading"><span className="spin" />Reading how everything hangs together</p>}
      {ground && ground !== 'none' && <CodeMap map={ground} project={project.path} {...(from ? { from } : {})} ideas={ideas} away={!onMap} {...askOf(all, busy, why, read)} onIdea={open} onFile={(folder, path) => cairvio.codeMap.file(project.path, folder, path)} />}
      <div className="scroll" ref={room} hidden={onMap}>
        {/* a step comes in front of its idea, so a half-written doubt is still there on the way back */}
        <div className={wide} hidden={near}>{inside}</div>
        {idea && near && <div className="column closer"><Near key={`${idea.name} ${at}`} project={project.path} idea={idea} at={at} onStep={(i) => goTo(i, true)} /></div>}
      </div>
    </main>
  );
}


/** One thing the app does, step by step. It goes through them once by itself, and a press on a step comes closer to it. */
function One({ project, idea, at, play, away, onAt, onNear, onAll, onSession, onPage }: { project: string; idea: Idea; at: number; play: boolean; /** A step stands in front of it. */ away: boolean; onAt: (i: number) => void; onNear: (i: number) => void; onAll: (a: All) => void; onSession: (id: string) => void; onPage: (path: string) => void }) {
  const [playing, setPlaying] = useState(play && !still());
  const step = idea.steps[at]!;
  const last = at >= idea.steps.length - 1;
  useEffect(() => { if (away) setPlaying(false); }, [away]);
  useEffect(() => {
    if (!playing || away) return;
    if (last) { setPlaying(false); return; }
    const next = setTimeout(() => onAt(at + 1), 1300 + step.say.length * 28);
    return () => clearTimeout(next);
  }, [playing, away, at, last, step]);
  return (
    <>
      <p className="motto">{idea.idea}</p>
      <section className="how" aria-label="How it goes">
        <Flow steps={idea.steps} sure={checked(idea)} at={at} onStep={onNear} />
        <div className="saying">
          <button className="tool" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!playing && last) onAt(0); setPlaying(!playing); }}><Icon name={playing ? 'stop' : 'run'} size={15} /></button>
          <p aria-live="polite">{step.say}</p>
          <span />
        </div>
      </section>
      {checked(idea).some((s) => !s) && <p className="soft unfound">Where an arrow is missing, Cairvio {checked(idea).includes(false) ? 'didn’t find' : 'couldn’t check'} the way from one to the other in the code.</p>}
      {idea.decisions.length > 0 && <h2>What was decided</h2>}
      {idea.decisions.map((d) => <Choice key={d.about} project={project} idea={idea.name} d={d} onAll={onAll} onSession={onSession} onPage={onPage} />)}
    </>
  );
}

const nowhere = (s: IdeaStep) => (s.kind === 'you' ? 'This is you, so there is no code for it.' : 'Cairvio doesn’t know where this stands in the code.');

/** One step as large as the page, with the lines that do it beside it. */
function Near({ project, idea, at, onStep }: { project: string; idea: Idea; at: number; onStep: (i: number) => void }) {
  const step = idea.steps[at]!, before = idea.steps[at - 1], after = idea.steps[at + 1];
  const [code, setCode] = useState<CodeAt | 'gone' | null>(null);
  useEffect(() => {
    let here = true;
    if (step.where) cairvio.ideas.code(project, step.where).then((c) => { if (here) setCode(c); }, () => { if (here) setCode('gone'); });
    return () => { here = false; };
  }, [project, step.where]);
  const line = Number(/:(\d+)/.exec(step.where ?? '')?.[1]);
  return (
    <>
      <section className={`nearer is-${step.kind}`} aria-label={step.who}>
        <i><Icon name={LOOK[step.kind]} size={54} /></i>
        <h2>{step.who}</h2>
        <p>{step.say}</p>
        {after && step.gives && idea.sure?.[at] && <span className="tag">{step.gives}<Icon name="next" size={12} />{after.who}</span>}
      </section>
      <section className="behind" aria-label="The code">
        {!step.where ? <p className="soft">{nowhere(step)}</p> : code === 'gone' ? <p className="soft">This code isn’t there anymore. Read the app again to find it.</p>
          : code && <><span className="dim">{code.path}</span><ol start={code.from}>{code.text.split('\n').map((l, i) => <li key={i} className={code.from + i === line ? 'here' : ''} value={code.from + i}><code>{l || ' '}</code></li>)}</ol></>}
      </section>
      <nav className="steps-by" aria-label="Steps">
        {before ? <button className="button quiet" onClick={() => onStep(at - 1)}><Icon name="back" size={14} />{before.who}</button> : <span />}
        {after ? <button className="button quiet" onClick={() => onStep(at + 1)}>{after.who}<Icon name="next" size={14} /></button> : <span />}
      </nav>
    </>
  );
}
