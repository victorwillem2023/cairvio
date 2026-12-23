import { useState } from 'react';
import type { Rule, Tried } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const all = (l: string[], and = 'and') => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${and} ${l.at(-1)}`);
const FEW = 5;

/** Which part may use which. Each can be tried: the plan above shows the line that Cairvio's check stops. */
export function Rules({ project, rules, onTry }: { project: string; rules: Rule[]; onTry: (t: Tried | null) => void }) {
  const [open, setOpen] = useState<{ key: string; tried: Tried | null } | null>(null);
  const [more, setMore] = useState(false);
  const press = async (r: Rule, key: string) => {
    if (open?.key === key) { setOpen(null); onTry(null); return; }
    const tried = await cairvio.tryRule(project, r.name, r.kind).catch(() => null);
    setOpen({ key, tried });
    onTry(tried);
  };
  return (
    <section className="keeps">
      <h2>Rules the parts keep</h2>
      <ul>{(more ? rules : rules.slice(0, FEW)).map((r) => {
        const key = `${r.kind} ${r.name}`, here = open?.key === key ? open : null;
        return (
          <li key={key} className={here ? 'here' : ''}>
            <Icon name="lock" size={15} />
            <span className="name">
              <strong>{r.kind === 'never' ? r.name : `${r.name} uses ${r.to.length ? `only ${all(r.to)}` : 'no other part'}`}</strong>
              {r.kind === 'never' && r.from.length > 0 && r.to.length > 0 && <small>No line from {all(r.from, 'or')} to {all(r.to, 'or')}</small>}
              {here && (here.tried ? (
                <small className={here.tried.stopped ? 'red' : 'amber'} role="status">{here.tried.stopped
                  ? <>Stopped. If {here.tried.file} ({here.tried.from}) used {here.tried.target ? `${here.tried.target} (${here.tried.to})` : `the ${here.tried.to}`}, the checks fail until it is gone.</>
                  : <>This one gets through the check, so the rule may be written too loosely.</>}</small>
              ) : <small className="soft">There is no code yet to try it with.</small>)}
            </span>
            {r.broken > 0 && <span className="tag" title="Older code that breaks it already. It may not get more.">{r.broken} known</span>}
            <button className="button small" aria-pressed={Boolean(here)} onClick={() => void press(r, key)}>{here ? 'Stop' : 'Try to break it'}</button>
          </li>
        );
      })}</ul>
      {rules.length > FEW && !more && <button className="more" onClick={() => setMore(true)}>{rules.length - FEW} more</button>}
    </section>
  );
}
