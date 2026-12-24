import { useState, type ReactNode } from 'react';
import { isHeavy } from '../shared/decided';
import { askedOf, endingOf, gotWorse, ideaOf, quietOf, warnsOnTop } from '../shared/ending';
import type { FlowAct } from '../shared/flow';
import { agentSaid } from '../shared/plain';
import type { SessionView } from '../shared/types';
import { DecidedCard } from './Decided';
import { Icon } from './Icon';
import { AskOther } from './Reports';
import { HandyCard } from './Scripts';
import { EffectCard } from './Shape';
import './ending.css';

/**
 * The one box under the agent's last words. What was asked for and who can check it have a line of their own. Code that got worse
 * stands in the bar on top. All else that is good to know waits behind one quiet line, so a new thing for the end goes in there and not under it.
 * `idea`: the card of an idea that waits, while something else goes first.
 */
export function Ending({ view, idea, onAct }: { view: SessionView; idea?: ReactNode; onAct: (what: FlowAct) => void }) {
  const [open, setOpen] = useState(false);
  const ending = endingOf(view), worse = ending?.effects.filter(gotWorse) ?? [], calm = ending?.effects.filter((e) => !gotWorse(e)) ?? [];
  // a key in a saved script is no small thing to know
  const spills = view.handy?.kept?.some((k) => k.spills), handy = view.handy && <HandyCard key="handy" session={view.id} now={view.handy} />;
  const waits = worse.length > 0 && !warnsOnTop(view);
  // the others stand open above this box
  const small = view.decided?.filter((d) => !isHeavy(d)) ?? [];
  const quiet: ReactNode[] = [
    ...(waits ? worse.map((e) => <EffectCard key={`${e.topic} ${e.code}`} effect={e} tidied={view.tidied === true} />) : []),
    ...(idea ? [idea] : []),
    ...calm.map((e) => <EffectCard key={`${e.topic} ${e.code}`} effect={e} />),
    ...(small.length ? [<DecidedCard key="decided" session={view.id} all={small} done={view.stages.includes('commit')} busy={false} />] : []),
    ...(handy && !spills ? [handy] : []),
  ];
  // after the yes the steps on top say it
  const asked = view.stages.includes('commit') || !ending ? null : askedOf(view);
  if (!asked && !ending?.other && !quiet.length && !spills) return null;
  return (
    <li className={`report atend${spills ? ' open' : ''}`}><ol>
      {asked && <li className="compare"><span className={asked.done === asked.of ? 'green' : 'dim'}><Icon name={asked.done === asked.of ? 'ok' : 'talk'} /></span><span className="name">What you asked for<small>{asked.done} of {asked.of} shown to work, or decided by you</small></span><button className="button small" onClick={() => onAct({ do: 'show', step: 'proof' })}>Compare</button></li>}
      {spills && handy}
      {ending?.other && <li className="checkit"><AskOther session={view.id} other={ending.other} /></li>}
      {quiet.length > 0 && <li>
        <button className="head" aria-expanded={open} onClick={() => setOpen(!open)}><span className="soft">Good to know</span><span className="dim cut">{quietOf({ ...view, decided: small }, calm, waits, idea ? agentSaid(ideaOf(view)?.title ?? '') : '').join(' · ')}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
        {open && <ol className="behind-line">{quiet}</ol>}
      </li>}
    </ol></li>
  );
}
