import { useEffect, useRef, type ReactNode } from 'react';
import { linesOf } from '../shared/flow';
import type { SessionView } from '../shared/types';
import { Icon } from './Icon';
import { PromiseList, type Opened } from './Promises';
import { ProofLine } from './ProofLine';
import { Examples } from './Replay';
import { AskOther, Checks, Review } from './Reports';
import { SecondCard } from './Second';
import { Film } from './TryIt';
import { Told } from './Verdict';

export type Panel = 'checks' | 'proof' | 'review';
export const PANELS: [Panel, string][] = [['proof', 'Proof'], ['checks', 'Checks'], ['review', 'Review']];
const HEAD: Record<Panel, string> = { proof: 'What you get, and what shows it', checks: 'Is the code all right?', review: 'What fresh eyes said' };

/** What the change stands on, beside the talk. The flow on top says how far it is, and this is where to look at it. */
export function ProofPanel({ view, at, busy, onWatch, onClose, ...open }: Opened & { view: SessionView; at: Panel; busy: boolean; onWatch: (tests: number[]) => void; onClose: () => void }) {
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
      <div className="scroll" ref={page}>{at === 'proof' ? <Shown view={view} busy={busy} onWatch={onWatch} {...open} /> : at === 'checks' ? <Checked view={view} /> : <Reviewed view={view} busy={busy} />}</div>
    </section>
  );
}

const Nothing = ({ children }: { children: ReactNode }) => <p className="soft nothing">{children}</p>;

function Shown({ view, busy, row, onRow, onWatch }: Opened & { view: SessionView; busy: boolean; onWatch: (tests: number[]) => void }) {
  const { promised, trying, replayed } = view, done = view.stages.includes('commit');
  const tests = trying?.tests ?? [], rows = promised?.rows ?? [];
  // what shows a promise stands with that promise
  const loose = tests.map((t, n) => ({ t, n })).filter(({ t }) => !t.proves?.some((id) => rows.some((r) => r.id === id)));
  const ran = tests.filter((t) => t.run).length;
  const guards = linesOf(view, 'proof').filter((l) => l.id === 'guards');
  // a difference stands with its own promise already
  const asked = rows.some((r) => r.stage === 'look') || promised?.now ? [] : linesOf(view, 'proof').filter((l) => l.id === 'asked' && l.tone !== 'good');
  return (
    <>
      {promised?.now && <p className="soft mark now"><span className="spin" />{promised.now === 'finding' ? 'Reading the plan' : 'Reading the code'}</p>}
      {promised?.failed && !promised.now && <p className="soft nothing">Cairvio couldn’t read the code this time.</p>}
      {promised && rows.length > 0 ? <PromiseList session={view.id} view={promised} trying={trying} busy={busy} done={done} row={row} onRow={onRow} onWatch={onWatch} /> : !promised?.now && <Nothing>What you get stands here once there is a plan.</Nothing>}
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
      {ran > 0 && !busy && !done && !trying?.now && <p className="belowit"><button className="button" onClick={() => onWatch(tests.map((_, n) => n))}><Icon name="run" size={14} />Try everything again</button></p>}
      {asked.length > 0 && <Told lines={asked} />}
      {guards.length > 0 && <div data-row="guards"><h3>How good the tests are</h3><Told lines={guards} /></div>}
      {replayed && (replayed === 'busy' || replayed.cannot || replayed.list.length > 0) && <div className="vowbox report" data-row="ran"><Examples session={view.id} now={replayed} /></div>}
      {Boolean(view.changes?.length) && !busy && ((view.verdict && view.verdict.state !== 'busy') || done) && <div className="belowit"><ProofLine session={view.id} /></div>}
    </>
  );
}

function Checked({ view }: { view: SessionView }) {
  const lines = linesOf(view, 'checks'), last = view.items.findLast((it) => it.kind === 'checks');
  if (!lines.length && !last) return <Nothing>The checks run once something is built.</Nothing>;
  return <>{lines.length > 0 && <Told lines={lines} />}{last && <><h3>The last run</h3><ol className="cards"><Checks checks={last.checks} tries={last.tries} /></ol></>}</>;
}

function Reviewed({ view, busy }: { view: SessionView; busy: boolean }) {
  const lines = linesOf(view, 'review'), review = view.items.findLast((it) => it.kind === 'review'), second = view.items.findLast((it) => it.kind === 'second');
  return (
    <>
      {lines.length > 0 && <Told lines={lines} />}
      {!review && !second && <Nothing>Nobody but the agent itself has read this change. That isn’t always needed.</Nothing>}
      <ol className="cards">{second && <SecondCard session={view.id} item={second} agent={view.agent ?? 'claude'} busy={busy} />}{review && <Review rounds={review.rounds} />}{view.other && <li className="report"><AskOther session={view.id} other={view.other} /></li>}</ol>
    </>
  );
}
