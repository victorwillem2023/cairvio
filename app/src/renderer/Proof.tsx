import { useEffect, useRef, type ReactNode } from 'react';
import { catches, gateOf, linesOf, repairOf, solveOf, type FlowAct } from '../shared/flow';
import { kitSaid } from '../shared/plain';
import type { Check, SessionView } from '../shared/types';
import { Icon } from './Icon';
import { Musts, PromiseList, type Opened } from './Promises';
import { ProofLine } from './ProofLine';
import { Examples } from './Replay';
import { AskOther, Review, TipText } from './Reports';
import { gotWorse } from '../shared/ending';
import { EffectCard } from './Shape';
import { LaterList } from './Later';
import { SecondCard } from './Second';
import { Film } from './TryIt';
import { Told } from './Verdict';

export type Panel = 'checks' | 'proof' | 'review';
export const PANELS: [Panel, string][] = [['proof', 'Proof'], ['checks', 'Checks'], ['review', 'Review']];
const HEAD: Record<Panel, string> = { proof: 'What you get, and what shows it', checks: 'Is the code all right?', review: 'What fresh eyes said' };

/** What the change stands on, beside the talk. The flow on top says how far it is, and this is where to look at it. */
export function ProofPanel({ view, at, busy, onAct, onWatch, onSession, onClose, ...open }: Opened & { onSession: (id: string) => void; view: SessionView; at: Panel; busy: boolean; onAct: (what: FlowAct) => void; onWatch: (tests: number[]) => void; onClose: () => void }) {
  const page = useRef<HTMLDivElement>(null);
  // its pictures and its code come in a moment later, and make it longer
  useEffect(() => {
    const it = open.row && page.current?.querySelector(`[data-row="${CSS.escape(open.row)}"]`);
    if (!it) return;
    const to = () => it.scrollIntoView({ block: it.clientHeight > page.current!.clientHeight ? 'start' : 'nearest' });
    to();
    const longer = new ResizeObserver(to), stop = setTimeout(() => longer.disconnect(), 1500);
    longer.observe(it);
    return () => { longer.disconnect(); clearTimeout(stop); };
  }, [open.row, at]);
  return (
    <section className="proofs" aria-label={HEAD[at]}>
      <header><h2>{HEAD[at]}</h2><button className="tool" aria-label="Close this" onClick={onClose}><Icon name="close" /></button></header>
      <div className="scroll" ref={page}>{at === 'proof' ? <Shown view={view} busy={busy} onWatch={onWatch} {...open} /> : at === 'checks' ? <Checked view={view} onAct={onAct} /> : <Reviewed view={view} busy={busy} onSession={onSession} />}</div>
    </section>
  );
}

const Nothing = ({ children }: { children: ReactNode }) => <p className="soft nothing">{children}</p>;

const Fold = ({ name, children }: { name: string; children: ReactNode }) => <details><summary>{name}<Icon name="down" size={14} /></summary>{children}</details>;

function Shown({ view, busy, row, onRow, onWatch }: Opened & { view: SessionView; busy: boolean; onWatch: (tests: number[]) => void }) {
  const { promised, trying, replayed } = view, done = view.stages.includes('commit');
  const tests = trying?.tests ?? [], rows = promised?.rows ?? [];
  // what shows a promise stands with that promise
  const loose = tests.map((t, n) => ({ t, n })).filter(({ t }) => !t.proves?.some((id) => rows.some((r) => r.id === id)));
  const did = tests.some((t) => t.run);
  const guards = linesOf(view, 'proof').filter((l) => l.id === 'guards');
  const ran = replayed && (replayed === 'busy' || replayed.cannot || replayed.list.length > 0) && <Examples session={view.id} now={replayed} />;
  // what needs no eye waits for a press
  const needs = (id: string) => linesOf(view, 'proof').some((l) => l.id === id && l.tone === 'look');
  // a difference stands with its own promise already
  const asked = rows.some((r) => r.stage === 'look') || promised?.now ? [] : linesOf(view, 'proof').filter((l) => l.id === 'asked' && l.tone !== 'good');
  return (
    <>
      {promised?.now && <p className="soft mark now"><span className="spin" />{promised.now === 'finding' ? 'Reading the plan' : 'Reading the code'}</p>}
      {view.since && <p className="soft nothing">It changed after this. What stands here is about the work before that, and nothing shows the newest code yet.</p>}
      {promised?.failed && !promised.now && <p className="soft nothing">Cairvio couldn’t read the code this time.</p>}
      {promised && rows.length > 0 ? <PromiseList session={view.id} view={promised} trying={trying} busy={busy} done={done} row={row} onRow={onRow} onWatch={onWatch} /> : !promised?.now && <Nothing>What you get stands here once there is a plan.</Nothing>}
      {Boolean(view.promises?.still?.length) && rows.length > 0 && <div className="still"><Musts lines={view.promises!.still!} name="And what you have now must keep working" /></div>}
      {loose.length > 0 && <><h3>Also tried in your app</h3><ul className="vows">{loose.map(({ t, n }) => {
        const id = `t${n}`, on = row === id, now = trying?.now?.test === n;
        const [tone, icon] = !t.run ? ['', 'more'] as const : t.run.state === 'good' ? ['green', 'ok'] as const : [t.run.state === 'bad' ? 'amber' : '', 'alert'] as const;
        return (
          <li key={t.name} data-row={id} className={on ? 'on' : ''}>
            <button className="vow" aria-expanded={on} onClick={() => onRow(on ? null : id)}><span className={`spot24 ${tone}`}>{now ? <span className="spin" /> : <Icon name={icon} size={14} />}</span><span className="say">{t.name}{t.run?.state === 'stuck' && <small className="dim">It couldn’t be tried. {t.run.why}</small>}{t.run?.state === 'bad' && <small className="amber">It went wrong when Cairvio tried it.</small>}</span><span className={on ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
            {on && <div className="vowbody">{t.run ? <Film session={view.id} n={n} test={t} run={t.run} fixable={!done} onAgain={busy || done || trying?.now ? undefined : () => onWatch([n])} />
              : !trying?.now && !busy && <div className="vowdo"><button className="button main" onClick={() => onWatch([n])}><Icon name="run" size={14} />Try it in my app</button></div>}</div>}
          </li>
        );
      })}</ul></>}
      {did && !busy && !done && !trying?.now && <p className="belowit"><button className="button" onClick={() => onWatch(tests.map((_, n) => n))}><Icon name="run" size={14} />Try everything again</button></p>}
      {asked.length > 0 && <Told lines={asked} />}
      {guards.length > 0 && <div className="gate" data-row="guards">{guards.some((l) => l.tone === 'look') ? <Told lines={guards} /> : <Fold name="How good the tests are"><Told lines={guards} /></Fold>}</div>}
      {ran && (needs('ran') ? <div className="vowbox report" data-row="ran">{ran}</div> : <div className="gate" data-row="ran"><Fold name="Before and after, with real input"><div className="vowbox report">{ran}</div></Fold></div>)}
      {Boolean(view.changes?.length) && !busy && ((view.verdict && view.verdict.state !== 'busy') || done) && <div className="belowit"><ProofLine session={view.id} /></div>}
    </>
  );
}

/** The gate: what stops the work stands open, and all else waits for a press. */
function Checked({ view, onAct }: { view: SessionView; onAct: (what: FlowAct) => void }) {
  const { stops, warns, before, fine, off, unread, part, skipped } = gateOf(view), repair = repairOf(view);
  const lines = linesOf(view, 'checks').filter((l) => (l.id !== 'checks' || !stops.length) && !(l.id === 'tests' && l.tone === 'note' && [...warns, ...before].some((c) => c.name === 'untested')));
  const worse = view.items.flatMap((it) => (it.kind === 'effect' && gotWorse(it.effect) ? [it.effect] : []));
  // its own card says more than the line
  const looks = lines.filter((l) => (l.tone === 'look' || l.tone === 'busy') && !(l.id === 'shape' && l.tone === 'look' && worse.length)), notes = lines.filter((l) => l.tone === 'note'), good = lines.filter((l) => l.tone === 'good' && l.id !== 'checks');
  if (!lines.length && !stops.length && !fine.length) return <Nothing>The checks run once something is built.</Nothing>;
  // while the agent works, the last run is about older code
  const older = !view.verdict && (view.loose === true || !view.stages.includes('commit'));
  return (
    <div className="gate">
      {older ? <p className="calm soft">{view.state === 'working' ? 'The agent is still working. The checks run again after that.' : 'This is from the last run. The code can have changed since.'}</p> : !stops.length && !looks.length && !worse.length && <p className="calm green"><Icon name="ok" size={16} />Nothing here stops you.</p>}
      {stops.length > 0 && <><h3>{stops.length === 1 ? 'This stops it' : `These ${stops.length} stop it`}</h3><ul className="stops">{stops.map((c) => <Stop key={c.name} check={c} />)}</ul>{repair && <div className="vowdo"><button className="button main" onClick={() => onAct(repair)}>Repair {stops.length === 1 ? 'it' : 'them'}</button></div>}</>}
      {looks.length > 0 && <Told lines={looks} />}
      {!older && worse.length > 0 && <ol className="cards">{worse.map((e) => <EffectCard key={`${e.topic} ${e.code}`} effect={e} tidied={view.tidied === true} past={view.stages.includes('commit')} />)}</ol>}
      {warns.length + notes.length > 0 && <details><summary><span className="amber"><Icon name="alert" size={15} /></span>{warns.length + notes.length === 1 ? '1 tip that stops nothing' : `${warns.length + notes.length} tips that stop nothing`}<Icon name="down" size={14} /></summary>{notes.length > 0 && <Told lines={notes} />}<ul className="stops">{warns.map((c) => <Tip key={c.name} check={c} act={solveOf(view, c)} onAct={onAct} />)}</ul></details>}
      {before.length > 0 && <details><summary><span className="dim"><Icon name="more" size={15} /></span>{before.length === 1 ? '1 is' : `${before.length} are`} about files this change didn’t touch<Icon name="down" size={14} /></summary><ul className="stops">{before.map((c) => <Tip key={c.name} check={c} act={solveOf(view, c)} onAct={onAct} />)}</ul></details>}
      {fine.length + good.length > 0 && <details><summary><span className="green"><Icon name="ok" size={15} /></span>{fine.length + good.length} are fine<Icon name="down" size={14} /></summary>{good.length > 0 && <Told lines={good} />}<ul className="fine">{fine.map((c) => <li key={c.name}>{c.label}</li>)}</ul></details>}
      {part.length > 0 && <details><summary><span className="dim"><Icon name="more" size={15} /></span>{part.length === 1 ? '1 check' : `${part.length} checks`} didn’t look at everything<Icon name="down" size={14} /></summary>{part.map((c) => <p key={c.name} className="soft">{c.label}: {c.note}</p>)}</details>}
      {unread.length > 0 && <details><summary><span className="dim"><Icon name="more" size={15} /></span>{unread.length === 1 ? '1 check' : `${unread.length} checks`} can’t read the code of this game yet<Icon name="down" size={14} /></summary><p className="soft">Nobody looked at these: {unread.map((c) => c.label.toLowerCase()).join(', ')}.</p></details>}
      {skipped.length > 0 && <p className="soft nothing">{skipped.length === 1 ? '1 check' : `${skipped.length} checks`} didn’t run: {skipped.map((c) => c.label.toLowerCase()).join(', ')}.</p>}
      {off > 0 && <p className="soft nothing">{off === 1 ? '1 check is' : `${off} checks are`} switched off for this project.</p>}
    </div>
  );
}

const Tip = ({ check, act, onAct }: { check: Check; act: FlowAct | null; onAct: (what: FlowAct) => void }) => <li><TipText check={check} titled onSolve={act ? () => onAct(act) : undefined} /></li>;

/** One rule in plain words. What the check printed itself waits behind a press. */
function Stop({ check }: { check: Check }) {
  const why = catches(check);
  return <li><strong>{check.label}</strong>{why && <small className="dim">It looks for: {why.charAt(0).toLowerCase()}{why.slice(1)}</small>}{check.note && <details><summary>What it said</summary><pre>{kitSaid(check.note)}</pre></details>}</li>;
}

function Reviewed({ view, busy, onSession }: { view: SessionView; busy: boolean; onSession: (id: string) => void }) {
  const lines = linesOf(view, 'review'), review = view.items.findLast((it) => it.kind === 'review'), second = view.items.findLast((it) => it.kind === 'second');
  return (
    <>
      {lines.length > 0 && <Told lines={lines} />}
      {!review && !second && <Nothing>Nobody but the agent itself has read this change. That isn’t always needed.</Nothing>}
      <ol className="cards">{second && <SecondCard session={view.id} item={second} agent={view.agent ?? 'claude'} busy={busy} listed={Boolean(view.looked)} />}{review && <Review rounds={review.rounds} />}{view.other && <li className="report"><AskOther session={view.id} other={view.other} /></li>}</ol>
      {Boolean(view.later?.length) && <LaterList session={view.id} list={view.later!} busy={busy} kept={view.stages.includes('commit')} onSession={onSession} />}
    </>
  );
}
