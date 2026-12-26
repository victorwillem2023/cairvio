import type { Newer, SessionInfo } from '../shared/types';

interface Looks { /** Whether this commit is in the project itself. */ onMain: (project: string, commit: string) => Promise<boolean>; /** Whether the project's own folder holds changes that aren't committed. */ unsaved: (project: string) => Promise<boolean> }

/**
 * What an app that opens from the project doesn't show, the newest first: work in a folder of its own that isn't in the project yet, and work in
 * the project's folder that isn't committed. `null`: something changed there, and no talk did it.
 */
export async function newerThan(at: Pick<SessionInfo, 'id' | 'project'>, sessions: SessionInfo[], { onMain, unsaved }: Looks): Promise<(Newer | null)[]> {
  const open = await unsaved(at.project).catch(() => false);
  const all = sessions.filter((s) => s.id !== at.id && s.project === at.project && !s.closed && !s.first && !s.spike).sort((a, b) => b.updated - a.updated);
  // one that has no folder of its own works in the project's
  const inPlace = (s: SessionInfo) => open && Boolean(s.loose) && !s.changes?.length;
  const away = await Promise.all(all.map(async (s) => inPlace(s) || (Boolean(s.changes?.length) && (s.loose || !s.landed || !(await onMain(s.project, s.landed))))));
  const found: (Newer | null)[] = all.filter((_, i) => away[i]).map(({ id, title }) => ({ id, title }));
  return open && !all.some(inPlace) ? [...found, null] : found;
}
