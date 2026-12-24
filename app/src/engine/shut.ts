import type { SessionInfo } from '../shared/types';
import { git } from './changes';

/** Finished work leaves the list this long after the person last had it open. */
export const LEAVES = 10 * 60_000;

/** An idea that was tried and nothing more: its code is thrown away, so nothing of it has to be kept. What changes after that is work again. */
export const onlyTried = (s: SessionInfo) => Boolean(s.spike?.end) && !s.changes?.length;

/**
 * Whether a session has nothing left to do, so it can leave the list by itself: its work is committed, its try-out ended, or it was only a
 * talk that the person has read. Work that isn't committed, also a small change after a commit, a question and an alarm keep it there.
 */
export function finished(s: SessionInfo): boolean {
  if (s.state !== 'quiet' || s.alarm || s.wakeAt || s.unheard || s.unread || s.loose || s.legs?.some((l) => l.state === 'busy')) return false;
  return s.stages.includes('commit') || s.stages.includes('push') || onlyTried(s) || (!s.stages.length && !s.changes?.length && !s.beside && !s.spike);
}

/** Whether closing it breaks something off, so the person is asked first. `busy`: its agent is in the middle of something, or runs something. */
export const asksFirst = (s: SessionInfo, busy: boolean) => busy || s.state === 'working' || Boolean(s.alarm || s.wakeAt);

/** Whether git has to say if everything is committed. Not for each session: the project itself can hold changes of someone else, and then none would ever leave. */
export const asksGit = (s: SessionInfo, ownFolder: boolean, topic: boolean) => Boolean(s.ran) || (!onlyTried(s) && (ownFolder || (!topic && s.stages.includes('commit'))));

/** Everything in this folder is committed. One that can't be read may hold work. */
export const allCommitted = (folder: string) => git(folder, ['status', '--porcelain']).then((s) => !s.trim(), () => false);
