import type { Question, SessionInfo, SessionState } from '../shared/types';

/** What to say on the person's desktop when a session's state changes, or nothing. */
export function noticeFor(before: SessionState | undefined, now: Pick<SessionInfo, 'state' | 'title'>, question: Question | null): { title: string; body: string } | null {
  if (before === now.state) return null;
  if (now.state === 'needs-you') return { title: now.title, body: question?.title ?? 'It needs you.' };
  if (now.state === 'quiet' && before === 'working') return { title: now.title, body: 'It’s done, and nothing waits for you.' };
  return null;
}
