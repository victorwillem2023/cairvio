import { useEffect, useRef, useState } from 'react';
import type { CodeAt, PromiseRow, PromiseView, SessionView, Shown } from '../shared/types';
import { Icon, type IconName } from './Icon';
import { Film } from './TryIt';

const { cairvio } = window;
const PROOF: Record<Shown['by'], [icon: IconName, name: string]> = { code: ['read', 'Code'], test: ['point', 'Test'], film: ['run', 'Film'], ran: ['other', 'Example'] };
type Node = 'done' | 'bad' | 'none' | 'skip';

/** How far a promise is, as three dots on a line. A dot that was skipped is one nobody planned. */
function dots(r: PromiseRow): [Node, Node, Node] {
  if (r.stage === 'planned') return [r.gap ? 'bad' : 'done', 'none', 'none'];
  if (r.stage === 'look') return r.proof[0]?.by === 'film' ? ['done', 'done', 'bad'] : [r.extra ? 'skip' : 'done', 'bad', 'none'];
  return [r.extra ? 'skip' : 'done', 'done', r.stage === 'built' || r.saved ? 'none' : 'done'];
}
const STEPS = ['Planned', 'Built', 'Proven'] as const;
const SAID: Record<PromiseRow['stage'], string> = { planned: 'Planned', built: 'Built, not proven', proven: 'Proven', look: 'Needs your eye', settled: 'You decided' };
const weak = (p: Shown) => p.by === 'test' && p.guard?.state === 'missed';
const lines = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** What this work gives the person, and how far each part is. It stays in place while the conversation goes on under it. */
export function Promises({ session, view, trying, busy, done, open, onOpen, onWatch }: { session: string; view: PromiseView; trying: SessionView['trying']; busy: boolean; /** It is committed: nothing goes to the agent anymore. */ done: boolean; open: boolean; onOpen: (open: boolean) => void; onWatch: () => void }) {
  const [shown, setShown] = useState<{ id: string; by: Shown['by'] } | null>(null);
  const [held, setHeld] = useState<{ id: string; why: string } | null>(null);
  const watch = (id: string, test: number) => { onWatch(); setHeld(null); void cairvio.app.try(session, [test]).then((why) => setHeld(why ? { id, why } : null)); };
  const { rows } = view;
  const proven = rows.filter((r) => r.stage === 'proven').length, look = rows.filter((r) => r.stage === 'look' || r.gap).length;
  const kept = rows.filter((r) => !r.extra).length;
  const planned = rows.every((r) => r.stage === 'planned');
  const watching = (r: PromiseRow) => trying?.now !== undefined && trying.now.test === r.watch;
  return (
    <section className="vows" aria-label="What you get">
      <button className="vowhead" aria-expanded={open} onClick={() => onOpen(!open)}>
        <strong>What you get</strong>
        <span className="pips" aria-hidden="true">{rows.map((r) => <i key={r.id} className={r.gap ? 'look' : r.stage} />)}</span>
        {!planned && kept > 0 && (done && !proven ? <span className="soft">You said yes</span> : <span className={proven === kept ? 'green' : 'soft'}>{proven} of {kept} proven</span>)}
        {planned && rows.length > 0 && <span className="soft">{lines(rows.length, 'promise', 'promises')}</span>}
        {look > 0 && <span className="amber mark"><Icon name="alert" size={14} />{planned ? `${look} not in the plan` : `${look} to look at`}</span>}
        {view.now && <span className="soft mark now"><span className="spin" />{view.now === 'finding' ? 'Reading the plan' : 'Reading the code'}</span>}
        {view.failed && !view.now && <span className="dim">Couldn’t read the code this time</span>}
        <span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span>
      </button>
      {open && rows.length > 0 && (
        <ul>
          <li className="steps" aria-hidden="true"><span /><span>{STEPS.map((s) => <b key={s}>{s}</b>)}</span><span /></li>
          {rows.map((r) => {
            const now = shown?.id === r.id ? r.proof.find((p) => p.by === shown.by) : undefined;
            return (
              <li key={r.id} className={`${r.stage}${r.asking ? ' up' : ''}`}>
                <div className="vow">
                  <p>{r.say}{r.says && !r.asking && <small className={r.stage === 'look' || r.gap ? 'amber' : 'dim'}>{r.says}</small>}</p>
                  <span className="track" role="img" aria-label={SAID[r.stage]}>{dots(r).map((d, i) => <i key={i} className={`${d}${i === 2 && r.stage === 'proven' ? ' shown' : ''}`}>{d === 'done' && i === 2 && <Icon name="ok" size={12} />}{d === 'bad' && '!'}</i>)}</span>
                  <span className="shows">
                    {r.proof.map((p) => <button key={p.by} className={`chip${weak(p) ? ' amber' : ''}`} aria-expanded={now === p} title={weak(p) ? 'This test also passes when the code is broken' : PROOF[p.by][1]} onClick={() => setShown(now === p ? null : { id: r.id, by: p.by })}><Icon name={weak(p) ? 'alert' : PROOF[p.by][0]} size={13} /><span>{PROOF[p.by][1]}</span></button>)}
                    {watching(r) ? <span className="spin" /> : r.watch !== undefined && !busy && r.stage !== 'proven' && <button className="chip main" title="Watch it" onClick={() => watch(r.id, r.watch!)}><Icon name="run" size={13} /><span>Watch it</span></button>}
                    {r.gap && !busy && <button className="chip main" title="Put it in the plan" onClick={() => void cairvio.promiseMissed(session, r.id)}><Icon name="plus" size={13} /><span>Put it in</span></button>}
                  </span>
                </div>
                {held?.id === r.id && !trying?.now && <p className="by soft" role="status">{held.why}</p>}
                {now && <Proof key={now.by} session={session} promise={r.id} proof={now} busy={busy || done} fixable={Boolean(trying)} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The thing itself: the lines of code, the test, or the film. */
function Proof(p: { session: string; promise: string; proof: Shown; busy: boolean; fixable: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  // the code and the pictures come in a moment later, and make it longer
  useEffect(() => {
    const watch = new ResizeObserver(() => box.current?.scrollIntoView({ block: 'nearest' }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return <div ref={box}><Shows {...p} /></div>;
}

/** `fixable`: the agent can still take on what went wrong. The film itself stays, also while it works and once the work is committed. */
function Shows({ session, promise, proof, busy, fixable }: { session: string; promise: string; proof: Shown; busy: boolean; fixable: boolean }) {
  if (proof.by === 'code') return <Lines session={session} where={proof.where} />;
  if (proof.by === 'test') return <Tested session={session} promise={promise} proof={proof} busy={busy} />;
  if (proof.by === 'ran') return <p className="by"><span className="green"><Icon name="ok" size={15} /></span>Cairvio ran it. {proof.input} gives: <strong>{proof.after}</strong></p>;
  return proof.of.run ? <Film session={session} n={proof.test} test={proof.of} run={proof.of.run} fixable={fixable} /> : <p className="by soft">The film isn’t here anymore.</p>;
}

/** What a test is worth: it passed, and whether it notices when the code is broken. */
function Tested({ session, promise, proof: { name, at, guard }, busy }: { session: string; promise: string; proof: Extract<Shown, { by: 'test' }>; busy: boolean }) {
  if (guard?.state === 'missed') return (
    <p className="by"><span className="amber"><Icon name="alert" size={15} /></span><span className="says">The test “{name}” also passes when the code is broken, and so do all other tests: nothing guards this.</span><span className="dim">{at}</span>
      {guard.sent ? <span className="soft">Sent to the agent</span> : !busy && <button className="button" onClick={() => void cairvio.app.stronger(session, promise)}>Make the test stronger</button>}
    </p>
  );
  return (
    <p className="by"><span className="green"><Icon name="ok" size={15} /></span><span className="says">The test “{name}” checks this, and all tests passed.{guard?.state === 'caught' && (guard.other ? ' Another test fails when the code is broken.' : ' It fails when the code is broken.')}</span><span className="dim">{at}</span>
      {guard?.state === 'unknown' && <span className="soft">Whether it notices broken code couldn’t be checked: {guard.why}</span>}
    </p>
  );
}

function Lines({ session, where }: { session: string; where: string }) {
  const [code, setCode] = useState<CodeAt | 'gone' | null>(null);
  useEffect(() => {
    let here = true;
    cairvio.promiseCode(session, where).then((c) => { if (here) setCode(c); }, () => { if (here) setCode('gone'); });
    return () => { here = false; };
  }, [session, where]);
  if (!code) return null;
  if (code === 'gone') return <p className="by soft">This code isn’t there anymore.</p>;
  const at = Number(/:(\d+)/.exec(where)?.[1]);
  return (
    <div className="behind"><span className="dim">Read by someone who didn’t know what you asked. {code.path}</span>
      <ol start={code.from}>{code.text.split('\n').map((l, i) => <li key={i} className={code.from + i === at ? 'here' : ''} value={code.from + i}><code>{l || ' '}</code></li>)}</ol>
    </div>
  );
}
