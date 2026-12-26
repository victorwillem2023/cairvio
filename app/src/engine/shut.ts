import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { waitsOn } from '../shared/ending';
import type { SessionInfo } from '../shared/types';
import { git } from './changes';
import { UNSURE } from './steps';

/** Finished work leaves the list this long after the person last had it open. */
export const LEAVES = 10 * 60_000;

/** An idea that was tried and nothing more: its code is thrown away, so nothing of it has to be kept. What changes after that is work again. */
export const onlyTried = (s: SessionInfo) => Boolean(s.spike?.end) && !s.changes?.length;

/**
 * Whether a session has nothing left to do, so it can leave the list by itself: its work is committed, its try-out ended, or it was only a
 * talk that the person has read. Work that isn't committed, also a small change after a commit, a question and an alarm keep it there.
 */
export function finished(s: SessionInfo): boolean {
  if (s.state !== 'quiet' || s.reviewing || s.alarm || s.wakeAt || s.unheard || s.unread || s.loose || s.places?.includes(UNSURE) || s.cards?.some(waitsOn) || s.legs?.some((l) => l.state === 'busy')) return false;
  // what waits on GitHub is not on main yet
  if (s.pull && s.landed !== 'main') return false;
  return s.stages.includes('commit') || s.stages.includes('push') || onlyTried(s) || (!s.stages.length && !s.changes?.length && !s.beside && !s.spike);
}

/** Whether closing it breaks something off, so the person is asked first. `busy`: its agent is in the middle of something, or runs something. */
export const asksFirst = (s: SessionInfo, busy: boolean) => busy || s.state === 'working' || Boolean(s.alarm || s.wakeAt);

/**
 * The folders where git has to say that everything is committed: every repo it can have changed something in. `own`: those its work still
 * has, `topic`: it had one of its own. The project isn't asked about for a talk that only looked: it can hold changes of someone else.
 */
export const mustBeClean = (s: SessionInfo, own: string[], topic: boolean) => [...new Set([...own, ...(s.places ?? []),
  ...(s.ran || (!topic && !onlyTried(s) && (s.stages.includes('commit') || s.stages.includes('push'))) ? [s.project] : [])])];

/** The repo a path of the agent lies in, as the folder that holds it. None for a file that no repo has, such as in the computer's own temporary folder: it can't be committed, and it stays where it is. */
export function repoAt(project: string, path: string): string[] {
  const own = process.platform === 'win32' ? path.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:') : path;
  const from = resolve(project, own.replace(/^~(?=[\\/]|$)/, () => homedir()));
  for (let at = from; ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) return [at];
    if (dirname(at) === at) break;
  }
  const inside = relative(project, from);
  // without git nothing says that the project's own files are saved, so it stays in the list
  return isAbsolute(inside) || inside.split(sep)[0] === '..' ? [] : [project];
}

/** Everything in this folder is committed. One that can't be read may hold work. */
export const allCommitted = (folder: string) => git(folder, ['status', '--porcelain']).then((s) => !s.trim(), () => false);

/** Normalizes a closed session's persisted state so its in-memory Session instance can be evicted instead of re-instantiated. */
export function settleClosed(info: SessionInfo): void {
  if (info.glancing) { delete info.glancing; info.state = 'needs-you'; }
  if (info.reviewing) { delete info.reviewing; if (info.state === 'quiet') info.state = 'needs-you'; }
  if (info.state === 'working' || info.wakeAt) { delete info.wakeAt; info.broken = true; info.state = 'needs-you'; }
}
