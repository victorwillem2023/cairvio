import { useState } from 'react';
import type { Verdict, VerdictLine } from '../shared/types';
import { lightsOf } from '../shared/lights';
import { Icon, type IconName } from './Icon';

const HEAD = { good: ['green', 'Good to go'], busy: ['soft', 'Still looking'], look: ['amber', ''] } as const;
/** What each light is about, in two words. */
const LIGHTS: Record<VerdictLine['id'], [name: string, icon: IconName]> = { asked: ['As you asked', 'talk'], checks: ['Checks', 'run'], shape: ['Clean code', 'shape'], grow: ['Ready to grow', 'grow'], fast: ['Fast', 'clock'], tests: ['Tested', 'point'], tried: ['Tried out', 'app'], ran: ['Before and after', 'other'], reach: ['What it may do', 'lock'], review: ['Reviewed', 'search'], second: ['Second look', 'helper'] };

/** All that is known about the change, as a row of lights. The cards above it hold the proof. `onAsked`: the promises on top tell more about the first light than a line here could. */
export function VerdictCard({ verdict: { state, look: all, lines }, asked = 0, onAsked }: { verdict: Verdict; /** How many promises need the person's eye. */ asked?: number; onAsked?: (() => void) | undefined }) {
  const [open, setOpen] = useState<VerdictLine['id'] | null>(null);
  const [tone, says] = HEAD[state];
  // that light can stand for more than one promise
  const look = all + (asked > 1 && lines.some((l) => l.id === 'asked' && l.tone === 'look') ? asked - 1 : 0);
  // what needs an eye is said right away; the rest waits for a press
  const lights = lightsOf(lines);
  const told = lights.flatMap((g) => g.lines.filter((l) => (l.tone === 'look' || g.id === open) && !(onAsked && l.id === 'asked')));
  return (
    <li className={`report verdict ${state === 'good' ? 'approved' : state === 'look' ? 'open' : ''}`} aria-live="polite">
      <div className="head"><span className="name">Can you say yes to this?</span><span className={`${tone} mark`}>{state === 'busy' && <span className="spin" />}<strong>{says || (look === 1 ? 'One thing to look at' : `${look} things to look at`)}</strong></span></div>
      <ul className="lights">{lights.map((l) => (
        <li key={l.id}><button className={l.tone} aria-expanded={l.lines.every((x) => told.includes(x))} aria-label={`${LIGHTS[l.id][0]}: ${l.lines.map((x) => x.say).join('. ')}`} onClick={() => (onAsked && l.id === 'asked' ? onAsked() : setOpen(open === l.id ? null : l.id))}><i>{l.tone === 'busy' ? <span className="spin" /> : <Icon name={LIGHTS[l.id][1]} size={18} />}</i>{LIGHTS[l.id][0]}</button></li>
      ))}</ul>
      {told.length > 0 && <ul className="lines">{told.map((l) => <li key={l.id}><span className={l.tone === 'look' ? 'amber' : l.tone === 'good' ? 'green' : 'dim'}><Icon name={l.tone === 'good' ? 'ok' : 'alert'} size={15} /></span><span>{l.say}</span>{l.more && <span className="dim">{l.more}</span>}</li>)}</ul>}
    </li>
  );
}
