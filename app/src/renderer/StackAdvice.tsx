import { useEffect, useState, type ReactNode } from 'react';
import { madeForStack, recommendStack, type StackAdvice } from '../shared/stack-advice';
import { piecesOf } from '../shared/starting';
import type { MadeHow, StackPick, Start, StartTool } from '../shared/types';
import { Icon } from './Icon';
import { MayStart } from './StartsIn';
import type { SummaryExtra } from './StartSummary';
import { Stack } from './Told';

const { cairvio } = window;

function StackWhy({ advice }: { advice: StackAdvice }) {
  return (
    <div className="stack-why">
      <Stack d={advice.figure} />
      {advice.alternatives.length > 0 && (
        <div className="stack-alts">
          <h4>Other options</h4>
          <ul>{advice.alternatives.map((o) => <li key={o.name}><strong>{o.name}.</strong> <span className="soft">{o.whyNot} When instead: {o.whenInstead}</span></li>)}</ul>
        </div>
      )}
    </div>
  );
}

function StackPickList({ advice, busy, onPick }: { advice: StackAdvice; busy: boolean; onPick: (p: StackPick | 'game-code' | StartTool) => void }) {
  return (
    <ul className="stack-pick">
      {advice.options.filter((o) => o.id !== 'godot').map((o) => (
        <li key={o.tool ? `plugin:${o.tool.name}` : o.id}>
          <div><strong>{o.label}</strong><span className="soft">{o.summary}</span></div>
          <span className="soft cost">{o.note}</span>
          <button type="button" className="button small" disabled={busy} aria-pressed={o.picked} aria-label={`${o.picked ? 'Picked' : 'Use this'}: ${o.label}`} onClick={() => onPick(o.tool ?? (o.id as StackPick | 'game-code'))}>{o.picked ? 'Picked' : 'Use this'}</button>
        </li>
      ))}
    </ul>
  );
}

/** Plain-English card showing what Cairvio picked and why, with expandable details and an optional override. */
export function StackAdviceCard({ advice, canChange, busy = false, note, onChoose, extraPicker }: {
  advice: StackAdvice;
  canChange: boolean;
  busy?: boolean;
  note?: string;
  onChoose?: (pick: StackPick | 'game-code' | StartTool | null) => void;
  extraPicker?: ReactNode;
}) {
  const [whyOpen, setWhyOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  useEffect(() => setPickOpen(false), [advice.id, advice.plugin, advice.title, note]);
  const pick = (next: StackPick | 'game-code' | StartTool | null) => { setPickOpen(false); onChoose?.(next); };
  const canPick = canChange && (Boolean(extraPicker) || (Boolean(onChoose) && advice.options.filter((o) => o.id !== 'godot').length > 1));
  return (
    <section className="stack-card" aria-label="What Cairvio picked for you">
      <div className="stack-head"><span className="tag">{advice.overridden ? 'Picked by you' : 'Picked for you'}</span><strong>{advice.title}</strong></div>
      <p>{advice.summary}</p>
      <p className="soft">{advice.why}</p>
      {note && <p className="soft">{note}</p>}
      {advice.checkNote && <p className="soft stack-note">{advice.checkNote}</p>}
      {advice.phoneSwitch && canChange && onChoose && (
        <div className="stack-phone">
          <span className="soft">{advice.phoneSwitch.why}</span>
          <button type="button" className="button small" disabled={busy} onClick={() => pick(advice.phoneSwitch!.to)}>{advice.phoneSwitch.label}</button>
        </div>
      )}
      <div className="stack-actions">
        <button type="button" className="link" aria-expanded={whyOpen} onClick={() => setWhyOpen(!whyOpen)}>{whyOpen ? 'Hide why' : 'Why this instead of other options?'}</button>
        {canPick && <button type="button" className="link" aria-expanded={pickOpen} onClick={() => setPickOpen(!pickOpen)}>{pickOpen ? 'Close options' : 'Pick something else'}</button>}
        {canChange && advice.overridden && onChoose && <button type="button" className="link" disabled={busy} onClick={() => pick(null)}>Use Cairvio’s pick</button>}
      </div>
      {whyOpen && <StackWhy advice={advice} />}
      {pickOpen && (extraPicker ?? <StackPickList advice={advice} busy={busy} onPick={pick} />)}
    </section>
  );
}

function useStackChoice(s: Start, onStack: (made: MadeHow | null) => void) {
  const [starts, setStarts] = useState<StartTool[]>([]);
  const [asking, setAsking] = useState<StartTool | null>(null);
  useEffect(() => { let here = true; void cairvio.starting.starts().then((l) => { if (here) setStarts(l); }, () => undefined); return () => { here = false; }; }, []);
  const advice = recommendStack(s, starts);
  const choose = (p: StackPick | 'game-code' | StartTool | null) => {
    if (p === null) { setAsking(null); onStack(null); return; }
    if (p === 'game-code') { setAsking(null); onStack({ with: 'code', add: [] }); return; }
    if (typeof p === 'object') { setAsking(p); return; }
    setAsking(null);
    onStack(madeForStack(p));
  };
  const body = asking
    ? <MayStart tool={asking} busy={!!s.doing} onBack={() => setAsking(null)} onNo={() => { setAsking(null); onStack(null); }} onYes={async (m) => { setAsking(null); onStack(m); }} />
    : <StackAdviceCard advice={advice} canChange={!s.path && !s.doing} busy={!!s.doing} onChoose={choose} />;
  return { advice, body };
}

/** Unified setup summary row for what Cairvio picked to build the project with. */
export function useStackRow(s: Start, onStack: (made: MadeHow | null) => void): SummaryExtra | null {
  const { advice, body } = useStackChoice(s, onStack);
  if (!piecesOf(s).length) return null;
  return {
    id: 'stack',
    icon: 'shape',
    label: 'Built with',
    summary: advice.title,
    hint: s.path ? 'Kept in docs/STACK.md' : 'Updates with your answers',
    defaultOpen: false,
    body,
  };
}

/** Timeline step on the Start page showing what Cairvio picked from the owner's answers, with one-click switching before creation. */
export function StackMoment({ s, onStack }: { s: Start; onStack: (made: MadeHow | null) => void }) {
  const { body } = useStackChoice(s, onStack);
  return (
    <li>
      <span className="sign"><Icon name="shape" size={15} /></span>
      <section>
        <h2>What Cairvio picked for you<span>{s.path ? 'Kept in docs/STACK.md' : 'Updates with your answers'}</span></h2>
        {body}
      </section>
    </li>
  );
}
