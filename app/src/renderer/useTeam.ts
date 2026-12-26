import { useCallback, useEffect, useRef, useState } from 'react';
import { FIRST_TEAM, type Team } from '../shared/roles';
import type { TeamChange, TeamNow } from '../shared/team';
import { said } from './Notes';

const { cairvio } = window;
export { hueOf } from '../shared/hues';

interface Use { project: string | undefined; run: <T>(what: () => Promise<T>) => Promise<T | undefined>; tell: (text: string, undo?: () => void) => void; hush: () => void; /** An agent can have written the file when this changes. */ pace: string }
/** The agents of a project. `run`: does it, and says why when it didn't work. */
export function useTeam({ project, run, tell, hush, pace }: Use) {
  const [at, setAt] = useState<{ of: string; now: TeamNow | null; why: string } | null>(null), asked = useRef(0), last = useRef<number | undefined>(undefined), open = useRef(project);
  open.current = project;
  /** Only the newest question counts: an older answer would put back what was changed meanwhile. */
  const take = (of: string, nth: number, now: TeamNow | null, why = '') => { if (open.current === of && asked.current === nth) setAt({ of, now, why }); };
  const read = useCallback(async () => { if (!project) return; const nth = ++asked.current; try { take(project, nth, await cairvio.team.get(project)); } catch (e) { take(project, nth, null, said(e)); } }, [project]);
  useEffect(() => { void read(); }, [read, pace]);
  useEffect(() => { const back = () => void read(); window.addEventListener('focus', back); return () => window.removeEventListener('focus', back); }, [read]);
  const change = async (c: TeamChange, says?: string): Promise<Team | undefined> => {
    const nth = ++asked.current, now = await run(() => cairvio.team.change(project!, c));
    if (!now) { void read(); return undefined; }
    take(project!, nth, now);
    last.current = now.back;
    // the way back of an earlier change would take this one along
    if (says) tell(says, now.back === undefined ? undefined : () => void change({ back: now.back! })); else hush();
    return now.team;
  };
  /** Somebody new, from what the person said about them. Nothing is kept yet. */
  const idea = (said: string) => cairvio.team.idea(project!, said);
  const here = at && at.of === project ? at : null;
  return { team: here?.now?.team ?? FIRST_TEAM, sounds: here?.now?.sounds ?? 0, change, idea, /** Takes back what was changed just now, as long as nothing came after it. */ wayBack: () => { const nth = last.current; return nth === undefined ? undefined : () => change({ back: nth }); }, /** It was read. */ ready: Boolean(here?.now), /** Why it can't be read. */ why: here?.why ?? '' };
}
