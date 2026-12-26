import type { Thinks } from '../engine/agent-idea';
import { canGoBack, changeTeam, forgetTeam, readTeam, soundsIn } from '../engine/team';
import type { TeamChange, TeamNow } from '../shared/team';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** So much is enough to say who somebody needs. */
const MOST_SAID = 600;

/** The team of a project. `mayChange`: refuses where nothing may be written. */
export function handleTeam(handle: Handle, { known, mayChange, idea, game }: { known: (project: string) => string; mayChange: (project: string) => string; idea: Thinks; game: (project: string) => Promise<boolean> }) {
  const now = async (project: string): Promise<TeamNow> => { const sounds = await soundsIn(project), back = canGoBack(project); return { team: readTeam(project), sounds, ...(back === undefined ? {} : { back }) }; };
  handle('team-get', (project: string) => now(known(project)));
  handle('team-change', (project: string, change: TeamChange) => { changeTeam(mayChange(project), change); return now(project); });
  handle('team-idea', async (project: string, said: string) => {
    const at = known(project), words = String(said ?? '').trim().slice(0, MOST_SAID);
    if (!words) throw Error('Say in a few words who you want in your team.');
    return idea({ project: at, said: words, team: readTeam(at), game: await game(at) });
  });
  return { of: readTeam, forget: forgetTeam };
}
