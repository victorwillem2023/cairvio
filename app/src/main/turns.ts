import { powerMonitor } from 'electron';
import { AtHome, letGo, turnsNow } from '../engine/turns';
import type { Project, TurnNow } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** Shows who has this computer, and tells the queue whether the person is at it. */
export function handleTurns(handle: Handle, { projects, tell }: { projects: () => Project[]; tell: (all: TurnNow[]) => void }): { watch: () => void } {
  let last = '';
  const now = () => { try { return turnsNow(projects()); } catch { return []; } };
  const look = () => { const all = now(), key = JSON.stringify(all); if (key !== last) { last = key; tell(all); } };
  handle('turns', now);
  handle('turn-go', (id: string) => { letGo(String(id)); });
  return { watch: () => {
    const home = new AtHome(), at = () => { home.look(powerMonitor.getSystemIdleTime()); look(); };
    at();
    setInterval(at, 3000).unref();
  } };
}
