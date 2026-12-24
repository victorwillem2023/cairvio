import { useEffect, useState } from 'react';
import type { CodeAt, PromiseRow, PromiseView, SessionView, Shown } from '../shared/types';
import { isPromise } from '../shared/flow';
import { Icon, type IconName } from './Icon';
import { Film } from './TryIt';

const { cairvio } = window;
const PROOF: Record<Shown['by'], [icon: IconName, name: string]> = { code: ['read', 'Code'], test: ['point', 'Test'], film: ['run', 'Replay'], ran: ['other', 'Example'] };
/** What shows a promise, and how far each is: one line per promise, and a press opens its film, its test and its code. */
const weak = (p: Shown) => p.by === 'test' && p.guard?.state === 'missed';
/** A film says the most, and the code the least. */
const ORDER: Shown['by'][] = ['film', 'test', 'ran', 'code'];
const FEW: Partial<Record<Shown['by'], string>> = { film: 'replay', test: 'test', ran: 'example', code: 'code' };

function mark(r: PromiseRow, busy: boolean): [tone: string, icon: IconName | null, says: string] {
  if (busy) return ['', null, 'Being tried now'];
  if (r.gap || r.stage === 'look') return ['amber', 'alert', 'Needs your eye'];
  if (r.stage === 'proven') return ['green', 'ok', 'Proven'];
  if (r.stage === 'settled') return ['mine', 'person', 'You decided'];
  return ['', 'more', r.stage === 'planned' ? 'Planned' : 'Not shown yet'];
}

export interface Opened { row: string | null; onRow: (row: string | null) => void }

/** `done`: it is committed, and nothing goes to the agent anymore; `busy`: the agent works; `onWatch`: does these tests while the person watches. */
export function PromiseList({ session, view: { rows }, trying, busy, done, row: open, onRow, onWatch }: Opened & { session: string; view: PromiseView; trying: SessionView['trying']; busy: boolean; done: boolean; onWatch: (tests: number[]) => void }) {
  return (
    <ul className="vows">{rows.map((r) => {
      const now = trying?.now !== undefined && trying.now.test === r.watch;
      const [tone, icon, says] = mark(r, now);
      const proof = ORDER.flatMap((by) => r.proof.filter((p) => p.by === by));
      const on = open === r.id;
      return (
        <li key={r.id} data-row={r.id} className={on ? 'on' : ''}>
          <button className="vow" aria-expanded={on} onClick={() => onRow(on ? null : r.id)}>
            <span className={`spot24 ${tone}`} role="img" aria-label={says}>{icon ? <Icon name={icon} size={14} /> : <span className="spin" />}</span>
            <span className="say">{r.say}{r.says && <small className={tone === 'amber' ? 'amber' : 'dim'}>{r.says}</small>}</span>
            <small className="vowhas dim">{proof.map((p) => FEW[p.by]).join(', ') || (r.also?.length ? `also in ${r.also.length} ${r.also.length === 1 ? 'case' : 'cases'}` : '')}</small>
            <span className={on ? 'flip' : ''}><Icon name="down" size={14} /></span>
          </button>
          {on && <div className="vowbody">
            {Boolean(r.also?.length) && <Musts lines={r.also!} />}
            {proof.length > 0 && <Tabs key={proof.map((p) => p.by).join()} session={session} promise={r.id} proof={proof} busy={busy || done} fixable={!done && Boolean(trying)} />}
            {!proof.length && !r.gap && <p className="by soft">{r.stage === 'planned' ? 'What shows this comes here once it is built.' : 'There is nothing to show for this yet.'}</p>}
            {!busy && !done && (r.gap || r.watch !== undefined || r.stage === 'built' || r.mine) && <div className="vowdo">
              {r.gap && <button className="button main" onClick={() => void cairvio.promiseMissed(session, r.id)}><Icon name="plus" size={14} />Put it in the plan</button>}
              {r.watch !== undefined && !trying?.now && r.stage !== 'proven' && !r.mine && <button className="button main" onClick={() => onWatch([r.watch!])}><Icon name="run" size={14} />Try it in my app</button>}
              {(r.stage === 'built' || r.mine) && isPromise(r) && <button className="button" title="You looked at it in your app, and it is right" onClick={() => void cairvio.promiseMine(session, r.id)}><Icon name={r.mine ? 'undo' : 'person'} size={14} />{r.mine ? 'I didn’t check it' : 'I checked it myself'}</button>}
            </div>}
          </div>}
        </li>
      );
    })}</ul>
  );
}

/** When it must still be true. The builder and the reviewers get these lines too. */
export const Musts = ({ lines, name = 'It must still work' }: { lines: string[]; name?: string }) => <div className="musts"><small className="dim">{name}</small><ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul></div>;

function Tabs({ session, promise, proof, busy, fixable }: { session: string; promise: string; proof: Shown[]; busy: boolean; fixable: boolean }) {
  const [by, setBy] = useState<Shown['by']>(proof[0]!.by);
  const now = proof.find((p) => p.by === by) ?? proof[0]!;
  return (
    <>
      <div className="vowtabs" role="group" aria-label="What shows it">{proof.map((p) => <button key={p.by} className={`chip${weak(p) ? ' amber' : ''}`} aria-pressed={p === now} title={weak(p) ? 'This test also passes when the code is broken' : undefined} onClick={() => setBy(p.by)}><Icon name={weak(p) ? 'alert' : PROOF[p.by][0]} size={13} />{PROOF[p.by][1]}</button>)}</div>
      <Shows key={now.by} session={session} promise={promise} proof={now} busy={busy} fixable={fixable} />
    </>
  );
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
