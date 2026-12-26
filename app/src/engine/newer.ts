import type { Newer, SessionInfo } from '../shared/types';

/** The other work on this project that isn't in the project itself yet, the newest first: an app that opens from the project doesn't show it. Only a talk that was left with a commit elsewhere needs git to tell. */
export async function newerThan(at: Pick<SessionInfo, 'id' | 'project'>, sessions: SessionInfo[], onMain: (project: string, commit: string) => Promise<boolean>): Promise<Newer[]> {
  const all = sessions.filter((s) => s.id !== at.id && s.project === at.project && !s.closed && !s.first && !s.spike && s.changes?.length).sort((a, b) => b.updated - a.updated);
  const away = await Promise.all(all.map(async (s) => s.loose || !s.landed || !(await onMain(s.project, s.landed))));
  return all.filter((_, i) => away[i]).map(({ id, title }) => ({ id, title }));
}
