import { useState, type ReactNode } from 'react';
import { isHeavy } from '../shared/decided';
import { NAMES } from '../shared/agents';
import { askedOf, endingOf, gotWorse, ideaOf, moreOf, warnsOnTop } from '../shared/ending';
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
 * The one line under the agent's last words, so the person reads the result and one question. The steps on top say how far it is and what
 * stops it. All else waits behind this line, so a new thing for the end goes in there and not under it.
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
  // after the yes the steps on top say it
  const asked = view.stages.includes('commit') || !ending ? null : askedOf(view);
  const behind: ReactNode[] = [
    ...(asked ? [<li key="asked" className="compare"><span className={asked.done === asked.of ? 'green' : 'dim'}><Icon name={asked.done === asked.of ? 'ok' : 'talk'} /></span><span className="name">What you asked for<small>{asked.done} of {asked.of} shown to work, or decided by you</small></span><button className="button small" onClick={() => onAct({ do: 'show', step: 'proof' })}>Compare</button></li>] : []),
    ...(waits ? worse.map((e) => <EffectCard key={`${e.topic} ${e.code}`} effect={e} tidied={view.tidied === true} />) : []),
    ...(idea ? [idea] : []),
    ...calm.map((e) => <EffectCard key={`${e.topic} ${e.code}`} effect={e} />),
    ...(small.length ? [<DecidedCard key="decided" session={view.id} all={small} done={view.stages.includes('commit')} busy={false} />] : []),
    ...(handy && !spills ? [handy] : []),
    ...(ending?.other ? [<li key="other" className="checkit"><AskOther session={view.id} other={ending.other} /></li>] : []),
  ];
  if (!behind.length && !spills) return null;
  const says = moreOf({ ...view, decided: small }, calm, { asked, worse: waits, idea: idea ? agentSaid(ideaOf(view)?.title ?? '') : '', ...(ending?.other ? { other: NAMES[ending.other.agent].short } : {}) });
  return (
    <li className={`report atend${spills ? ' open' : ''}`}><ol>
      {spills && handy}
      {behind.length > 0 && <li>
        <button className="head" aria-expanded={open} onClick={() => setOpen(!open)}><span className="soft">More about this</span><span className="dim cut">{says.join(' · ')}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
        {open && <ol className="behind-line">{behind}</ol>}
      </li>}
    </ol></li>
  );
}
