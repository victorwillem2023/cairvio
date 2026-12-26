import { PULL_NOTE } from '../shared/pull';
import { atPlace } from '../shared/pull-place';
import type { Linked, SessionInfo } from '../shared/types';

type Of = Pick<SessionInfo, 'project' | 'state' | 'closed'>;
const near = (path: string, linked: Linked[], project: string) => project === path || linked.some((l) => l.path === project);

/** The sessions of the open project and of the repos that belong with it. What is of another project stays out of sight. */
export const inSight = <S extends Of>(sessions: S[], path: string, linked: Linked[]): S[] => sessions.filter((s) => near(path, linked, s.project));

/** The sessions that wait for the person in other projects, under the folder of each, or of the project it is a part of. The list of projects says how many there are. */
export function waitElsewhere<S extends Of>(sessions: S[], path: string, linked: Linked[], under: Record<string, string> = {}): Map<string, S[]> {
  const all = new Map<string, S[]>();
  for (const s of sessions) if (s.state === 'needs-you' && !s.closed && !near(path, linked, s.project)) { const at = under[s.project] ?? s.project; all.set(at, [...(all.get(at) ?? []), s]); }
  return all;
}

export const waitWords = (n: number) => (n === 1 ? '1 waits for you' : `${n} wait for you`);

const STAGE = { plan: 'Plan approved', build: 'Building', check: 'Checked', commit: 'Saved', push: 'On GitHub' } as const;

/** The few words under a session in the list. */
export function note(s: SessionInfo): string {
  if (s.first && s.state !== 'waiting') return s.state === 'working' ? 'Being made' : 'To play with';
  if (s.spike && s.state !== 'waiting') return s.spike.end === 'built' ? 'Being built' : s.spike.end === 'dropped' ? 'Tried, not built' : s.spike.end ? 'Tried' : s.spike.note ? 'You decide' : 'Trying an idea';
  if (s.state === 'waiting') return 'Waits for your plan';
  if (s.reviewing) return 'Reviewing';
  const at = s.stages.at(-1);
  // work without a plan, and work that goes on after its commit, changes files without a new stage
  if (s.state === 'working' && s.loose && (!at || at === 'plan' || at === 'commit' || at === 'push')) return STAGE.build;
  if (s.pull && s.landed !== 'main' && s.state !== 'working' && !s.loose) return atPlace(s.pull.url, s.pull.lost ? 'Can’t see it on GitHub' : PULL_NOTE[s.pull.state]);
  return at ? STAGE[at] : s.state === 'working' ? 'At work' : '';
}
