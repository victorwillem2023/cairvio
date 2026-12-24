import type { Where } from './Sidebar';

/** The page each project was last on. Settings and the start of a project are things to do once, so nobody comes back to them. */
export const wasOn = (last: Record<string, Where>, path: string, place: Where): Record<string, Where> =>
  place === 'settings' || place === 'start' || last[path] === place ? last : { ...last, [path]: place };

/** The page a project opens on: its start as long as that isn't finished, else where the person was, and the first time the project itself, or its board as long as Cairvio isn’t switched on there. */
export const opensOn = (last: Record<string, Where>, path: string, starting: boolean, on = true): Where => (starting ? 'start' : last[path] ?? (on ? 'project' : 'board'));
