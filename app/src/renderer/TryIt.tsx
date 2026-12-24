import { useEffect, useState } from 'react';
import type { PromiseRow, SessionView, TryRun, TryTest } from '../shared/types';
import { Icon, type IconName } from './Icon';

const { cairvio } = window;
/** How long each picture stays when the film plays. */
const BEAT = 1300;

type Trying = NonNullable<SessionView['trying']>;

const END: Record<TryRun['state'], [tone: string, icon: IconName]> = { good: ['green', 'ok'], bad: ['amber', 'alert'], stuck: ['dim', 'alert'] };

/** What Cairvio can do in the app to show that the change works. It does them where the person can watch, and keeps the film. One line, until something goes on in it. `first`: nothing else asks for the person now. */
export function TryIt({ session, trying: { tests, now }, promises = [], first, onWatch }: { session: string; trying: Trying; promises?: PromiseRow[] | undefined; first: boolean; onWatch: () => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const watch = (which: number[]) => { onWatch(); setOpen(null); setHeld(null); void cairvio.app.try(session, which).then(setHeld); };
  const ran = tests.filter((t) => t.run).length;
  const bad = tests.filter((t) => t.run && t.run.state !== 'good').length;
  const [unfolded, setUnfolded] = useState<boolean | null>(null);
  const list = Boolean(now) || (unfolded ?? bad > 0);
  // the film of the last one that ran opens by itself, or of the first that went wrong
  const wrong = tests.findIndex((t) => t.run?.state === 'bad');
  const shown = now ? now.test : open ?? (wrong >= 0 ? wrong : tests.findLastIndex((t) => t.run));
  return (
    <div className="tryit" aria-live="polite">
      <div className="head">
        <button className="fold" aria-expanded={list} disabled={Boolean(now)} onClick={() => setUnfolded(!list)}><span className="name">See it work</span><span className={list ? 'flip' : ''}><Icon name="down" size={14} /></span>{ran > 0 && !now && <span className={`${bad ? 'amber' : 'green'} mark`}><Icon name={bad ? 'alert' : 'ok'} size={14} />{bad ? `${ran - bad} of ${ran} worked` : 'It works'}</span>}</button>
        {now ? <button className="button small" onClick={() => void cairvio.app.stopTry()}><Icon name="stop" size={14} />Stop</button>
          : <button className={`button small ${ran || !first ? '' : 'main'}`} onClick={() => watch(tests.map((_, i) => i))}><Icon name="run" size={14} />{ran ? 'Watch again' : 'Watch it'}</button>}
      </div>
      {held && !now && <p className="ended soft" role="status">{held}</p>}
      {list && <ul>{tests.map((t, i) => (
        <li key={t.name}>
          <button className="row" aria-expanded={shown === i} disabled={Boolean(now)} onClick={() => (t.run ? setOpen(shown === i ? -1 : i) : watch([i]))}>
            <State test={t} busy={now?.test === i} /><span>{t.name}{shows(t, promises)}</span>{t.run && <Icon name="down" size={14} />}
          </button>
          {now?.test === i && <Steps test={t} at={now.step} />}
          {!now && shown === i && t.run && <Film session={session} n={i} test={t} run={t.run} onAgain={() => watch([i])} />}
        </li>
      ))}</ul>}
    </div>
  );
}

/** Which promise a test shows, unless its name says that already. */
function shows(t: TryTest, promises: PromiseRow[]) {
  const all = promises.filter((p) => t.proves?.includes(p.id) && p.say !== t.name);
  return all.length > 0 && <small className="dim">Shows: {all.map((p) => p.say).join(', ')}</small>;
}

function State({ test, busy }: { test: TryTest; busy: boolean }) {
  if (busy) return <span className="spin" />;
  const [tone, icon] = test.run ? END[test.run.state] : ['dim', 'run' as const];
  return <span className={tone}><Icon name={icon} size={15} /></span>;
}

const Steps = ({ test, at }: { test: TryTest; at: number }) => (
  <ol className="doing">{test.steps.map((s, i) => <li key={i} className={i < at ? 'done' : i === at ? 'now' : 'later'}><span>{i < at ? <Icon name="ok" size={12} /> : i + 1}</span>{s.say}</li>)}</ol>
);

/** The pictures of a test, one per step, with a slider through them. */
export function Film({ session, n, test, run, fixable = true, onAgain }: { session: string; n: number; test: TryTest; run: TryRun; fixable?: boolean; onAgain?: (() => void) | undefined }) {
  const last = Math.max(0, run.steps - 1);
  const [pictures, setPictures] = useState<string[] | null>(null);
  const [at, setAt] = useState(run.state === 'good' ? 0 : last);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { let here = true; void cairvio.app.film(session, n).then((p) => { if (here) setPictures(p); }); return () => { here = false; }; }, [session, n, run]);
  useEffect(() => {
    if (!playing) return;
    const next = setTimeout(() => (at < last ? setAt(at + 1) : setPlaying(false)), BEAT);
    return () => clearTimeout(next);
  }, [playing, at, last]);
  const step = test.steps[at];
  const failed = run.state !== 'good' && at === last;
  const again = run.state === 'stuck' && onAgain && <div className="ended"><button className="button" onClick={onAgain}><Icon name="reload" size={14} />Try again</button></div>;
  if (!run.steps || !step) return <><p className="ended soft">{run.why ?? 'It didn’t start.'}</p>{again}</>;
  return (
    <div className="film">
      {pictures?.[at] ? <img src={pictures[at]} alt={step.say} /> : <div className="none">{pictures && <span className="dim">There is no picture of this step.</span>}</div>}
      <p className={failed ? 'amber' : ''}><strong>{step.say}</strong>{failed && run.why && <span> {run.why}</span>}</p>
      {last > 0 ? <div className="slide">
        <button className="tool" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!playing && at === last) setAt(0); setPlaying(!playing); }}><Icon name={playing ? 'stop' : 'run'} /></button>
        <input type="range" min={0} max={last} value={at} aria-label="Step of the test" aria-valuetext={step.say} style={{ '--at': at / last } as React.CSSProperties} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} />
        <span className="dim">{at + 1} of {test.steps.length}</span>
      </div> : run.state !== 'good' && test.steps.length > 1 && <p className="ended soft">It stopped at the first of {test.steps.length} steps, so there is only this picture.</p>}
      {run.clean && <p className="ended soft">Your app remembered something from before that was in the way, so this was done in a fresh one.</p>}
      {again}
      {run.state === 'bad' && (test.sent ? <p className="ended soft">Sent to the agent</p> : fixable && <div className="ended"><button className="button main" onClick={() => void cairvio.app.fixTry(session, n)}>Have it solved</button></div>)}
    </div>
  );
}
