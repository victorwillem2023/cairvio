import type { Question, SessionInfo, SessionState } from '../shared/types';

/** What to say on the person's desktop when a session's state changes, or nothing. `where`: its project, when there are more. */
export function noticeFor(before: SessionState | undefined, now: Pick<SessionInfo, 'state' | 'title' | 'reviewing'>, question: Question | null, where?: string): { title: string; body: string } | null {
  if (before === now.state) return null;
  const title = where ? `${where}: ${now.title}` : now.title;
  if (now.state === 'needs-you') return { title, body: question?.title ?? 'It needs you.' };
  if (now.state === 'quiet' && before === 'working' && !now.reviewing) return { title, body: 'It’s done, and nothing waits for you.' };
  return null;
}
