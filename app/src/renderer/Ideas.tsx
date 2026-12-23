import { useEffect, useState } from 'react';
import type { CodeAt, Idea, Ideas as All, Project } from '../shared/types';
import { Atlas } from './Atlas';
import { Choice } from './Choice';
import { Flow } from './Flow';
import { Icon } from './Icon';

const { cairvio } = window;
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/** What the app does for people, as pictures. Press one to see how it goes and what was decided for it. */
export function Ideas({ project, onSession, onPage, onBack }: { project: Project; onBack: () => void; onSession: (id: string) => void; onPage: (path: string) => void }) {
  const [all, setAll] = useState<All | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [together, setTogether] = useState(false);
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
  if (!all) return <main className="main"><header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>How it works</h1></header></main>;

  const idea = all.ideas.find((i) => i.name === name);
  if (idea) return <One key={idea.name} project={project.path} idea={idea} onAll={setAll} onBack={() => setName(null)} onSession={onSession} onPage={onPage} />;
  const old = all.ideas.some((i) => i.old);
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>How it works</h1>
        {all.ideas.length > 1 && <div className="switch" role="group" aria-label="Show">{([[false, 'One by one'], [true, 'All together']] as const).map(([t, label]) => <button key={label} aria-pressed={together === t} onClick={() => setTogether(t)}>{label}</button>)}</div>}
        {all.at && <span className="soft when">{busy ? <><span className="spin" />Reading the code again</> : `Read on ${day(all.at)}`}</span>}
        {all.at && <button className="button quiet" aria-label="Read again" title="Read the code again. Uses a little of your plan." disabled={busy} onClick={read}><Icon name="reload" size={14} /><span className="long">Read again</span></button>}
      </header>
      <div className="scroll"><div className="column wide">
        {why && <p className="notice">{why}</p>}
        {old && !busy && <p className="soft moved-on"><Icon name="clock" size={14} />Some code changed since. Read it again when you want the newest pictures.</p>}
        {!all.ideas.length && (
          <section className="unread">
            <Flow steps={[{ who: 'You', kind: 'you', say: '' }, { who: 'Your screens', kind: 'screen', say: '' }, { who: 'Your rules', kind: 'rule', say: '' }, { who: 'What comes out', kind: 'result', say: '' }]} />
            <h2>See the ideas in your app</h2>
            <button className="button main" disabled={busy} onClick={read}>{busy && <span className="spin" />}{busy ? 'Reading your code' : 'Draw them'}</button>
            <span className="soft">{busy ? 'This takes a few minutes. You can go on with something else.' : 'Takes a few minutes and a little of your plan.'}</span>
          </section>
        )}
        {together && all.ideas.length > 1 ? <Atlas ideas={all.ideas} onOpen={setName} /> : all.ideas.length > 0 && <ul className="ideas">{all.ideas.map((i) => (
          <li key={i.name}><button onClick={() => setName(i.name)}>
            <Flow steps={i.steps} />
            <strong>{i.name}{i.old && <span className="amber" title="The code changed since this was drawn"><Icon name="clock" size={14} /><span className="unseen">The code changed since</span></span>}</strong>
            <span className="soft">{i.idea}</span>
          </button></li>
        ))}</ul>}
        {!all.ideas.length && all.written.length > 0 && <section className="written">
          <h2>Choices you wrote down</h2>
          <ul>{all.written.slice(-12).map((w) => <li key={w.path}><button className="tag" onClick={() => onPage(w.path)}><Icon name="docs" size={13} />{w.title}</button></li>)}</ul>
        </section>}
      </div></div>
    </main>
  );
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function One({ project, idea, onAll, onBack, onSession, onPage }: { project: string; idea: Idea; onAll: (a: All) => void; onBack: () => void; onSession: (id: string) => void; onPage: (path: string) => void }) {
  const [at, setAt] = useState(0);
  // it goes through the steps once by itself; a press takes over
  const [playing, setPlaying] = useState(!still());
  const [code, setCode] = useState<CodeAt | 'gone' | null>(null);
  const step = idea.steps[at] ?? idea.steps[0]!;
  const last = at >= idea.steps.length - 1;
  useEffect(() => {
    if (!playing) return;
    if (last) { setPlaying(false); return; }
    const next = setTimeout(() => setAt(at + 1), 1300 + step.say.length * 28);
    return () => clearTimeout(next);
  }, [playing, at, last, step]);
  const go = (i: number) => { setPlaying(false); setAt(i); setCode(null); };
  const show = () => { setPlaying(false); if (code) setCode(null); else void cairvio.ideas.code(project, step.where!).then(setCode, () => setCode('gone')); };
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label="Back to all ideas" onClick={onBack}><Icon name="back" /></button><h1 className="grow">{idea.name}</h1></header>
      <div className="scroll"><div className="column idea">
        <p className="thought">{idea.idea}</p>
        <section className="how" aria-label="How it goes">
          <Flow steps={idea.steps} at={at} onStep={go} />
          <div className="saying">
            <button className="tool" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!playing && last) { setAt(0); setCode(null); } setPlaying(!playing); }}><Icon name={playing ? 'stop' : 'run'} size={15} /></button>
            <p aria-live="polite">{step.say}</p>
            {step.where ? <button className="button quiet" aria-expanded={code !== null} onClick={show}><Icon name="terminal" size={14} />Code</button> : <span />}
          </div>
          {code && (code === 'gone' ? <p className="soft behind">This code isn’t there anymore. Read the ideas again.</p>
            : <div className="behind"><span className="dim">{code.path}</span><ol start={code.from}>{code.text.split('\n').map((l, i) => <li key={i} className={code.from + i === Number(/:(\d+)/.exec(step.where!)?.[1]) ? 'here' : ''} value={code.from + i}><code>{l || ' '}</code></li>)}</ol></div>)}
        </section>
        {idea.decisions.length > 0 && <h2>What was decided</h2>}
        {idea.decisions.map((d) => <Choice key={d.about} project={project} idea={idea.name} d={d} onAll={onAll} onSession={onSession} onPage={onPage} />)}
      </div></div>
    </main>
  );
}
