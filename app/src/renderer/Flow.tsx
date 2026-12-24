import type { Actor, IdeaStep } from '../shared/types';
import { Icon, type IconName } from './Icon';

export const LOOK: Record<Actor, IconName> = { you: 'person', screen: 'app', rule: 'settings', data: 'data', outside: 'web', result: 'ok' };

/** How something in the app goes, from what a person does to what comes out. With `onStep` it is large, and every step can be pressed. An arrow the code doesn't bear out (`sure`) is left away. */
export function Flow({ steps, sure, at, onStep }: { steps: IdeaStep[]; sure?: (boolean | null)[]; at?: number; onStep?: (i: number) => void }) {
  return (
    <ol className={onStep ? 'trip large' : 'trip'}>
      {steps.map((s, i) => {
        const inside = <><i><Icon name={LOOK[s.kind]} size={onStep ? 26 : 19} /></i><span>{s.who}</span></>;
        return (
          <li key={i} className={`is-${s.kind}${at === undefined ? '' : i === at ? ' here' : i < at ? ' past' : ' ahead'}${i && sure && !sure[i - 1] ? ' loose' : ''}`} data-zoom={onStep ? i : undefined}>
            {onStep ? <button aria-current={i === at ? 'step' : undefined} aria-label={`Step ${i + 1}, ${s.who}: ${s.say}`} onClick={() => onStep(i)}>{inside}</button> : <div>{inside}</div>}
            {onStep && s.gives && i < steps.length - 1 && (!sure || sure[i]) && <em aria-hidden="true">{s.gives}</em>}
          </li>
        );
      })}
    </ol>
  );
}
