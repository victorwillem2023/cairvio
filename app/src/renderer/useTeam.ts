import { useCallback, useEffect, useState } from 'react';
import { FIRST_TEAM, type Helper, type Team } from '../shared/roles';
import type { TeamChange, TeamNow } from '../shared/team';
import { HUES as MINDS } from './WallCard';

const { cairvio } = window;
const OWN = ['#7ab0ff', '#d8c07a', '#a5cf7a', '#d79be0', '#e0a48c', '#86c5d8'];
const HUES: Partial<Record<Helper | 'you', string>> = { maker: '#8fc46b', seller: '#e58fb8', ...MINDS };
/** The colour of somebody. One that the person made up keeps its own, also when others leave. */
export const hueOf = (by: Helper | 'you', team: Team) => HUES[by] ?? OWN[Math.max(0, team.filter((m) => m.id.startsWith('own-')).findIndex((m) => m.id === by)) % OWN.length]!;

/** The agents of a project. `run`: does it, and says why when it didn't work. `pace`: an agent can have written the file. */
export function useTeam(project: string | undefined, run: <T>(what: () => Promise<T>) => Promise<T | undefined>, tell: (text: string, undo?: () => void) => void, hush: () => void, pace: string) {
  const [at, setAt] = useState<(TeamNow & { of: string }) | null>(null);
  const read = useCallback(async () => { if (project) { const now = await run(() => cairvio.team.get(project)); if (now) setAt({ of: project, ...now }); } }, [project]);
  useEffect(() => { void read(); }, [read, pace]);
  useEffect(() => { const back = () => void read(); window.addEventListener('focus', back); return () => window.removeEventListener('focus', back); }, [read]);
  const change = async (c: TeamChange, says?: string): Promise<Team | undefined> => {
    const now = await run(() => cairvio.team.change(project!, c));
    if (!now) return undefined;
    setAt({ of: project!, ...now });
    // the way back of an earlier change would take this one along
    if (says) tell(says, () => void change({ back: true })); else hush();
    return now.team;
  };
  return { team: at && at.of === project ? at.team : FIRST_TEAM, sounds: at && at.of === project ? at.sounds : 0, change };
}
