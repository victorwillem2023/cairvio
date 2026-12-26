import { canGoBack, changeTeam, forgetTeam, readTeam, soundsIn } from '../engine/team';
import type { TeamChange, TeamNow } from '../shared/team';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** The team of a project. `mayChange`: refuses where nothing may be written. */
export function handleTeam(handle: Handle, { known, mayChange }: { known: (project: string) => string; mayChange: (project: string) => string }) {
  const now = async (project: string): Promise<TeamNow> => { const sounds = await soundsIn(project), back = canGoBack(project); return { team: readTeam(project), sounds, ...(back === undefined ? {} : { back }) }; };
  handle('team-get', (project: string) => now(known(project)));
  handle('team-change', (project: string, change: TeamChange) => { changeTeam(mayChange(project), change); return now(project); });
  return { of: readTeam, forget: forgetTeam };
}
