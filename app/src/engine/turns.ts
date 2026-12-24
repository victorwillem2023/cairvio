import { basename, isAbsolute, join, relative } from 'node:path';
import type { Project, TurnNow } from '../shared/types';
import { inLine, letGo, turnsDir } from '../../../payload/workflow/tools/lib/turns.mjs';
import { saveFile } from './save';

/** After this long without a key or the mouse, work that waits for quiet may start. */
export const AWAY = 120;

const within = (folder: string, path: string) => { const to = relative(path, folder); return !to || (!to.startsWith('..') && !isAbsolute(to)); };

/** Who has this computer and who waits, who works first. It works for every project and also for agents outside this window. */
export function turnsNow(projects: Pick<Project, 'path' | 'name'>[], dir = turnsDir()): TurnNow[] {
  return inLine(dir).map((t): TurnNow => ({
    id: t.id, what: t.what, where: projects.find((p) => within(t.folder, p.path))?.name ?? basename(t.folder), screen: t.lanes.includes('screen'), since: t.started ?? t.since,
    state: t.started ? 'busy' : t.waitsForYou ? 'you' : 'waits',
  })).sort((a, b) => Number(b.state === 'busy') - Number(a.state === 'busy'));
}

/** Tells the queue whether the person is at the computer, and only when that changes. */
export class AtHome {
  private said: boolean | null = null;
  constructor(private readonly dir = turnsDir(), private readonly pid = process.pid) {}
  look(idle: number) {
    const away = idle >= AWAY;
    if (away === this.said) return;
    try { saveFile(join(this.dir, 'person.json'), JSON.stringify({ pid: this.pid, away })); this.said = away; } catch { /* the next look */ }
  }
}

export { letGo };
