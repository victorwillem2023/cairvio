import { useState, type ReactNode } from 'react';
import { askedOf, endingOf, gotWorse, quietOf, simplerOf } from '../shared/ending';
import type { FlowAct } from '../shared/flow';
import type { SessionView } from '../shared/types';
import { DecidedCard } from './Decided';
import { Icon } from './Icon';
import { AskOther } from './Reports';
import { HandyCard } from './Scripts';
import { EffectCard } from './Shape';
import './ending.css';

/**
 * The one box under the agent's last words. What needs an eye has a line of its own: code that got worse, and who can check the work.
 * All else that is good to know waits behind one quiet line, so a new thing for the end goes in there and not under it.
 */
export function Ending({ view, onAct }: { view: SessionView; onAct: (what: FlowAct) => void }) {
  const [open, setOpen] = useState(false);
  const ending = endingOf(view), worse = ending?.effects.filter(gotWorse) ?? [], calm = ending?.effects.filter((e) => !gotWorse(e)) ?? [];
  // a key in a saved script is no small thing to know
  const spills = view.handy?.kept?.some((k) => k.spills), handy = view.handy && <HandyCard key="handy" session={view.id} now={view.handy} />;
  const quiet: ReactNode[] = [
    ...calm.map((e) => <EffectCard key={`${e.topic} ${e.code}`} effect={e} />),
    ...(view.decided ? [<DecidedCard key="decided" session={view.id} all={view.decided} done={view.stages.includes('commit')} />] : []),
    ...(handy && !spills ? [handy] : []),
  ];
  // after the yes the steps on top say it
  const asked = view.stages.includes('commit') || !ending ? null : askedOf(view);
  if (!worse.length && !ending?.other && !quiet.length && !spills) return null;
  return (
    <li className={`report atend${worse.length || spills ? ' open' : ''}`}><ol>
      {asked && <li className="compare"><span className={asked.done === asked.of ? 'green' : 'dim'}><Icon name={asked.done === asked.of ? 'ok' : 'talk'} /></span><span className="name">What you asked for<small>{asked.done} of {asked.of} shown to work, or decided by you</small></span><button className="button small" onClick={() => onAct({ do: 'show', step: 'proof' })}>Compare</button></li>}
      {worse.map((e) => { const simpler = simplerOf(view, e); return <EffectCard key={`${e.topic} ${e.code}`} effect={e} tidied={view.tidied === true} onSimpler={simpler ? () => onAct(simpler) : undefined} />; })}
      {spills && handy}
      {ending?.other && <li className="checkit"><AskOther session={view.id} other={ending.other} /></li>}
      {quiet.length > 0 && <li>
        <button className="head" aria-expanded={open} onClick={() => setOpen(!open)}><span className="soft">Good to know</span><span className="dim cut">{quietOf(view, calm).join(' · ')}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
        {open && <ol className="quietly">{quiet}</ol>}
      </li>}
    </ol></li>
  );
}
