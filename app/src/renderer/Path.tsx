import { useEffect, useRef, useState, type ReactNode } from 'react';
import { nameOf, stepsOf, suggest, type Act, type Door, type Goes, type PathNow, type Step, type StepKey, type Suggestion } from '../shared/path';
import type { Project } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import './path.css';

const { cairvio } = window;

/** What the buttons of the path need from the page they stand on. */
export interface Ways { onPlace: (to: Goes | 'project') => void; onOpen: (id: string) => void; /** Shows a step; left out: on the page of the project. */ onStep?: (step: StepKey) => void }

/** How far the project is, and the one thing that makes sense now. `path`: left out for a part that has no path of its own. */
export function usePath(path: string | undefined, places: readonly string[], cards: number | null) {
  const [at, setAt] = useState<{ of: string; now: PathNow } | null>(null);
  const [why, setWhy] = useState('');
  const open = useRef(path);
  open.current = path;
  const take = (of: string, ask: Promise<PathNow>, quiet = false) => ask.then((now) => { if (open.current === of) { setAt({ of, now }); setWhy(''); } }, (e) => { if (!quiet && open.current === of) setWhy(said(e)); });
  useEffect(() => { setWhy(''); if (path) void take(path, cairvio.path.get(path), true); }, [path]);
  const now = at && at.of === path ? at.now : null;
  return {
    again: () => { if (path) void take(path, cairvio.path.get(path), true); },
    steps: now && stepsOf(now, places, cards), next: now && suggest(now, places, cards), why,
    tick: (step: StepKey, on: boolean) => { if (path) void take(path, cairvio.path.tick(path, step, on)); },
    cover: now?.cover, send: now?.facts.send,
    putCover: (key: string) => { if (path) void take(path, cairvio.path.cover(path, key)); },
    ready: now !== null,
    later: (s: Suggestion) => { if (path) void take(path, cairvio.path.later(path, nameOf(s), s.print)); },
  };
}

/** Does what a button of the path says. One press at a time. */
export function useAct(project: string, { onPlace, onOpen, onStep }: Ways) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const act = async (a: Act) => {
    if ('to' in a) { onPlace(a.to); return; }
    if ('step' in a) { if (onStep) onStep(a.step); else onPlace('project'); return; }
    setBusy(true); setWhy('');
    if ('show' in a) { await cairvio.path.show(project).catch((e: unknown) => setWhy(said(e))); setBusy(false); return; }
    try { onOpen('app' in a ? await cairvio.live.begin(project) : await cairvio.begin({ project, ...a.start })); } catch (e) { setWhy(said(e)); }
    setBusy(false);
  };
  return { act, busy, why };
}

/** The seven steps with one of them open. `what`: the three lines about the project, which stand in their own step. */
export function PathSteps({ steps, at, onAt, onTick, act, busy, sent, what }: { steps: Step[]; at: StepKey; onAt: (step: StepKey) => void; onTick: (step: StepKey, on: boolean) => void; act: (a: Act) => void; busy: boolean; /** So often a button elsewhere led here. */ sent: number; what: ReactNode }) {
  const here = steps.find((s) => s.key === at) ?? steps[0]!, last = steps.length - 1, i = steps.indexOf(here);
  return (
    <section className="trail" aria-label="From idea to finished">
      <ol>{steps.map((s, n) => (
        <li key={s.key} className={s.by ? 'ok' : ''}>
          <button aria-expanded={s === here} aria-controls="path-step" onClick={() => onAt(s.key)}><i>{s.by ? <Icon name="ok" size={15} /> : n + 1}</i><strong>{s.name}</strong><span>{s.now}</span></button>
        </li>
      ))}</ol>
      <div id="path-step" style={sent ? { animationName: sent % 2 ? 'here' : 'here-again' } : undefined} className={`step ${i === 0 ? 'first' : i === last ? 'last' : ''}`}>
        <h2>{here.habit}</h2>
        {/* it stays there behind the other steps, so half a sentence isn’t lost by a look at one of them */}
        <div hidden={here.key !== 'what'}>{what}</div>
        {here.facts.length > 0 && <ul className="soft">{here.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
        {(here.doors.length > 0 || here.tick) && <div className="doors">
          {here.doors.map((d: Door) => <button key={d.label} className="button" disabled={busy} title={d.title} onClick={() => act(d.act)}>{d.label}</button>)}
          {here.tick && <button className="button quiet tick" onClick={() => onTick(here.key, here.by !== 'you')}>{here.by === 'you' ? 'Take that back' : here.tick}</button>}
        </div>}
      </div>
    </section>
  );
}

/** The suggestion large, above a board without cards: there it is all there is to do. */
export function PathCard({ s, busy, why, onAct, onLater }: { s: Suggestion; busy: boolean; why: string; onAct: () => void; onLater: () => void }) {
  return (
    <div className="front">
      <section className="goon blue" aria-label="What comes next">
        <div><p className="why">Cairvio suggests</p><h2>{s.title}</h2><p className="soft">{s.why}</p>{why && <p className="red" role="alert">{why}</p>}</div>
        <button className="button quiet" title="It stays away until something changes" onClick={onLater}>Not now</button>
        <button className="button main-one" disabled={busy} onClick={onAct}>{busy && <span className="spin" />}{s.button}</button>
      </section>
    </div>
  );
}

/** The same suggestion as a line above the board. */
export function PathLine({ s, busy, why, first, onAct, onLater }: { s: Suggestion; busy: boolean; why: string; first: boolean; onAct: () => void; onLater: () => void }) {
  const [open, setOpen] = useState(first);
  return (
    <li className="report wanted">
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="light" /></span><span className="name">{s.title}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && <div className="idea"><p className="soft">{s.why}</p>{why && <p className="red" role="alert">{why}</p>}<span className="keep-or"><button className="button small" title="It stays away until something changes" onClick={onLater}>Not now</button><button className="button small main" disabled={busy} onClick={onAct}>{busy && <span className="spin" />}{s.button}</button></span></div>}
    </li>
  );
}
