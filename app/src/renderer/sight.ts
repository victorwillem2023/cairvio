import type { Linked, SessionInfo } from '../shared/types';

type Of = Pick<SessionInfo, 'project' | 'state'>;
const near = (path: string, linked: Linked[], project: string) => project === path || linked.some((l) => l.path === project);

/** The sessions of the open project and of the repos that belong with it. What is of another project stays out of sight. */
export const inSight = <S extends Of>(sessions: S[], path: string, linked: Linked[]): S[] => sessions.filter((s) => near(path, linked, s.project));

/** The sessions that wait for the person in other projects, under the folder of each. The list of projects says how many there are. */
export function waitElsewhere<S extends Of>(sessions: S[], path: string, linked: Linked[]): Map<string, S[]> {
  const all = new Map<string, S[]>();
  for (const s of sessions) if (s.state === 'needs-you' && !near(path, linked, s.project)) all.set(s.project, [...(all.get(s.project) ?? []), s]);
  return all;
}

export const waitWords = (n: number) => (n === 1 ? '1 waits for you' : `${n} wait for you`);
