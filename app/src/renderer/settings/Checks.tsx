import type { Force } from '../../shared/types';
import { ALWAYS, CHECKS, GROUPS, type Group } from '../../shared/checks';
import { Icon } from '../Icon';
import { FORCES, forceOf } from './changed';
import { Line, withKey, type Edit } from './rows';

/** What the checks do when they find something. Closed groups first: few people change more than one or two. */
export function Checks({ read, rules, onRules }: Edit) {
  const phase = rules.phase ?? 'production';
  const force = (c: string) => forceOf(rules, read, c);
  const own = (c: string) => rules.checks?.[c] !== undefined;
  const says = (list: string[]) => {
    const n = (f: Force) => list.filter((c) => force(c) === f).length;
    return [n('fail') && `${n('fail')} stop you`, n('advise') && `${n('advise')} warn`, n('off') && `${n('off')} off`].filter(Boolean).join(', ');
  };
  const choose = (check: string, f: Force) => onRules({ ...rules, checks: withKey(rules.checks, check, f === (read.presets[phase].checks[check] ?? 'fail') ? undefined : f) });
  const row = (c: string) => {
    const known = read.known[c];
    const name = CHECKS[c]?.label ?? c;
    return (
      <Line key={c} name={<>{name}{own(c) && <span className="own">your choice</span>}</>} about={<>{CHECKS[c]?.catches ?? 'A check of this project itself'}{known ? <span title="These were there already. Only new ones count."> · {known} known</span> : null}</>}>
        <span className="switch force" role="group" aria-label={name}>{FORCES.map(([f, label]) => <button key={f} className={f} aria-pressed={f === force(c)} onClick={() => choose(c, f)}>{label}</button>)}</span>
      </Line>
    );
  };
  const mine = read.checks.filter((c) => read.rules.checks?.[c] !== undefined || own(c));
  return (
    <>
      <p className="soft">{says(read.checks)}. That comes from how many people rely on it, and you can change each one.</p>
      {mine.length > 0 && <section><h2>Changed by you</h2><ul className="lines">{mine.map(row)}</ul></section>}
      <div className="folds">
        {(Object.keys(GROUPS) as Group[]).map((g) => {
          const list = read.checks.filter((c) => (CHECKS[c]?.group ?? 'tidy') === g && !mine.includes(c));
          return list.length > 0 && <details key={g}><summary><span className="grow">{GROUPS[g]}</span><span className="dim">{says(list)}</span><Icon name="down" size={14} /></summary><ul className="lines">{list.map(row)}</ul></details>;
        })}
        <details><summary><span className="grow">Always on</span><span className="dim">Nobody can loosen these</span><Icon name="down" size={14} /></summary><ul className="lines">{read.always.map((a) => <Line key={a} name={ALWAYS[a] ?? a} />)}</ul></details>
      </div>
    </>
  );
}
