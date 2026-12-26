import { useState, type ReactNode } from 'react';
import type { Verdict, VerdictLine } from '../shared/types';
import { lightsOf } from '../shared/lights';
import { Icon, type IconName } from './Icon';

const HEAD = { good: ['green', 'Good to go'], busy: ['soft', 'Still looking'], look: ['amber', ''] } as const;
/** What each light is about, in two words. */
const LIGHTS: Record<VerdictLine['id'], [name: string, icon: IconName]> = { asked: ['As you asked', 'talk'], checks: ['Checks', 'run'], shape: ['Clean code', 'shape'], grow: ['Ready to grow', 'grow'], fast: ['Fast', 'clock'], tests: ['Tested', 'point'], guards: ['Tests that notice', 'change'], tried: ['Tried out', 'app'], ran: ['Before and after', 'other'], reach: ['What it may do', 'lock'], review: ['Reviewed', 'search'], second: ['Second look', 'helper'] };

/**
 * All that is known about the change, as a row of lights with the proof behind them: a press on a light opens what it stands on.
 * `behind`: the proof itself, for the lights that have more than a line.
 * `waits`: a question to the person stands below, so nothing opens by itself. `children`: what always stands under it.
 */
export function VerdictCard({ verdict: { state, look, lines }, behind = {}, waits = false, children }: { behind?: Partial<Record<VerdictLine['id'], ReactNode>>; waits?: boolean; children?: ReactNode; verdict: Verdict }) {
  const [open, setOpen] = useState<VerdictLine['id'] | null>();
  const [tone, says] = HEAD[state];
  // what needs an eye is said right away; the rest waits for a press
  const lights = lightsOf(lines);
  // one at a time: the first that needs an eye opens by itself, unless a question already asks for the person
  const opened = open === undefined ? (waits ? undefined : lights.find((g) => g.lines.some((l) => l.tone === 'look' && behind[l.id]))?.id) : open;
  const proof = lights.find((g) => g.id === opened)?.lines.filter((l) => behind[l.id]) ?? [];
  const told = lights.flatMap((g) => g.lines.filter((l) => (l.tone === 'look' || ((l.id === 'ran' || l.id === 'second') && l.tone === 'note') || g.id === opened) && !(l.id === 'ran' && proof.includes(l))));
  return (
    <li className={`report verdict ${state === 'good' ? 'approved' : state === 'look' ? 'open' : ''}`} aria-live="polite">
      <div className="head"><span className="name">Can you say yes to this?</span><span className={`${tone} mark`}>{state === 'busy' && <span className="spin" />}<strong>{says || (look === 1 ? 'One thing to look at' : `${look} things to look at`)}</strong></span></div>
      <ul className="lights">{lights.map((l) => (
        <li key={l.id}><button className={l.tone} aria-expanded={opened === l.id} aria-label={`${LIGHTS[l.id][0]}: ${l.lines.map((x) => x.say).join('. ')}`} onClick={() => setOpen(opened === l.id ? null : l.id)}><i>{l.tone === 'busy' ? <span className="spin" /> : <Icon name={LIGHTS[l.id][1]} size={18} />}</i>{LIGHTS[l.id][0]}</button></li>
      ))}</ul>
      {proof.map((l) => <div key={l.id} className="proof">{behind[l.id]}</div>)}
      {told.length > 0 && <ul className="lines">{told.map((l) => <li key={l.id}><span className={l.tone === 'look' ? 'amber' : l.tone === 'good' ? 'green' : 'dim'}><Icon name={l.tone === 'good' ? 'ok' : 'alert'} size={15} /></span><span>{l.say}{l.whys?.map((w) => <small key={w}>{w}.</small>)}</span>{l.more && <span className="dim">{l.more}</span>}</li>)}</ul>}
      {children}
    </li>
  );
}

/** Lines of the verdict on their own, with the reasons under them. */
export const Told = ({ lines }: { lines: VerdictLine[] }) => (
  <ul className="told-lines">{lines.map((l) => (
    <li key={l.id}><span className={l.tone === 'look' ? 'amber' : l.tone === 'good' ? 'green' : 'dim'}>{l.tone === 'busy' ? <span className="spin" /> : <Icon name={l.tone === 'good' ? 'ok' : 'alert'} size={15} />}</span><span>{l.say}{l.more && <small>{l.more}</small>}{l.whys?.map((w) => <small key={w}>{w}.</small>)}</span></li>
  ))}</ul>
);
