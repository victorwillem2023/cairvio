import type { SessionInfo } from '../shared/types';

/** Finished work leaves the list this long after the person last had it open. */
export const LEAVES = 10 * 60_000;

/**
 * Whether a session has nothing left to do, so it can leave the list by itself: its work is committed, its try-out ended, or it was only a
 * talk that the person has read. Work that isn't committed, also a small change after a commit, a question and an alarm keep it there.
 */
export function finished(s: SessionInfo): boolean {
  if (s.state !== 'quiet' || s.alarm || s.wakeAt || s.unheard || s.unread || (s.loose && !s.spike?.end) || s.legs?.some((l) => l.state === 'busy')) return false;
  return s.stages.includes('commit') || s.stages.includes('push') || Boolean(s.spike?.end) || (!s.stages.length && !s.changes?.length && !s.beside && !s.spike);
}
