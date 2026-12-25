import type { SessionView } from './types';

type StepId = 'plan' | 'build' | 'checks' | 'proof' | 'review' | 'yes';
type StepState = 'done' | 'busy' | 'stuck' | 'open' | 'later';

type Of = Pick<SessionView, 'state' | 'round' | 'loose' | 'since' | 'doing'>;

/** The steps while the agent works on something nobody said yes to yet. What it builds now has to go through all that follows again. */
export function roundState({ round }: Of, id: StepId, { now, whole }: { /** What the step it is at looks like. */ now: StepState; /** Everything it promised was shown on this code. */ whole: boolean }): StepState {
  // nothing it ran says where it is: without checks on this code it is still building
  const at = round?.at ?? (round?.checks ? undefined : 'build');
  if (id === at) return now;
  if (id === 'plan' || id === 'build') return 'done';
  if (at === 'build' || id === 'yes') return 'later';
  return (id === 'proof' ? whole : round?.[id]) ? 'done' : at === 'yes' ? 'open' : 'later';
}

/** Whether it goes on after the yes: the agent itself, or a helper it left working. */
export const goesOn = (view: Of) => view.state === 'working' || Boolean(view.doing);

/** The steps after the yes. `was`: how each stood for the work the person said yes to. A new round shows as one, and never as done. */
export function keptState(view: Of, id: StepId, was: boolean, asks: boolean): StepState {
  const { round, loose, since } = view, going = goesOn(view), at = going || asks ? round?.at : undefined;
  if (id === at) return asks ? 'stuck' : 'busy';
  if (id === 'plan' || id === 'build') return 'done';
  const wait = going && (at === 'build' || loose) ? 'later' : 'open';
  if (at === 'build') return 'later';
  if (id === 'yes') return loose ? (going ? 'later' : 'stuck') : 'done';
  if (id === 'proof') return was && !since ? 'done' : wait;
  return (loose || since ? round?.[id] : was) ? 'done' : wait;
}

/** What the proof still misses after the yes, in one sentence. Undefined when all of it was shown. */
export function unshownAfter(view: Of, { shown, of, was }: { shown: number; of: number; was: boolean }): string | undefined {
  if (!was) return !of ? 'Cairvio has no proof that it does what you asked.' : of === 1 ? 'Cairvio has no proof for the one promise it made.' : `Cairvio has no proof for ${of - shown} of the ${of} promises.`;
  return view.since ? 'It changed after the proof, so nothing shows the newest code.' : undefined;
}
