import type { NotIn, SessionInfo } from '../shared/types';

interface Looks { /** Whether this commit is in the project itself. */ onMain: (project: string, commit: string) => Promise<boolean>; /** Whether the project's own folder holds changes that aren't committed. */ unsaved: (project: string) => Promise<boolean>; /** Whether the project has a commit that this folder misses. */ behind: (project: string, folder: string) => Promise<boolean> }
type At = Pick<SessionInfo, 'id' | 'project' | 'beside'>;

/** What an app that opened from the project doesn't show: what was committed after it opened, work in folders of its own that isn't in the project yet, and what isn't committed in the project's folder. */
export async function notIn(at: At, sessions: SessionInfo[], { onMain, unsaved, behind }: Looks): Promise<NotIn> {
  const [open, old] = await Promise.all([unsaved(at.project).catch(() => false), at.beside ? behind(at.project, at.beside.folder).catch(() => false) : false]);
  const all = sessions.filter((s) => s.id !== at.id && s.project === at.project && !s.closed && !s.first && !s.spike).sort((a, b) => b.updated - a.updated);
  const away = await Promise.all(all.map(async (s) => Boolean(s.changes?.length) && (s.loose || !s.landed || !(await onMain(s.project, s.landed)))));
  const named = ({ id, title }: SessionInfo) => ({ id, title });
  // one without a folder of its own works in the project's; whether it changed just this, nobody knows
  const there = open ? all.find((s) => s.loose && !s.changes?.length) : undefined;
  return { old, work: all.filter((_, i) => away[i]).map(named), ...(open ? { open: there ? { by: named(there) } : {} } : {}) };
}
