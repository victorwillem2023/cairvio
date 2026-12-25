import type { Made, SessionInfo } from './types';

/** A picture of a session. `from`: taken of the app after a change, or made or looked at in the talk. */
export interface Shot { from: 'seen' | 'made'; id: string; name: string }

/** What a session made. A page counts once it is committed, because then it is in the docs. */
export function thingsOf(s: SessionInfo): Made[] {
  const pages = s.stages.includes('commit') ? (s.changes ?? []).flatMap((c) => c.areas.flatMap((a) => a.files)).filter((f) => /^docs\/.+\.md$/.test(f.path) && f.kind !== 'gone') : [];
  return [...(s.made ?? []), ...pages.map((f): Made => ({ id: `page ${f.path}`, kind: 'page', name: f.name, path: f.path }))];
}

/** So many pictures stand beside each other. */
const MOST = 4;
/** Its last pictures, the newest one last. Those of the app itself come last: they show how the work ended. */
export const shotsIn = (s: SessionInfo): Shot[] => [
  ...(s.made ?? []).filter((m) => m.kind === 'picture').map((m): Shot => ({ from: 'made', id: m.id, name: m.name })),
  ...(s.seen ?? []).map((l): Shot => ({ from: 'seen', id: l.id, name: `The app at ${l.page}` })),
].slice(-MOST);

/** What can be read again: the plan that was approved last, and its pages. */
export function readsIn(s: SessionInfo): Made[] {
  // two folders of one session can both hold the same page
  const all = [...new Map(thingsOf(s).map((m) => [m.id, m])).values()], plan = all.findLast((m) => m.kind === 'plan');
  return [...(plan ? [plan] : []), ...all.filter((m) => m.kind === 'page' || m.kind === 'link')];
}

/** So much of what the person typed last is kept. */
export const YOU = 220;

/** A text as one plain line, cut at a word. */
export function inShort(text: string, most: number): string {
  const flat = text.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1').replace(/^\s*(?:#+|[-*>]|\d+\.)\s+/gm, '').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
  if (flat.length <= most) return flat;
  const cut = flat.slice(0, most), space = cut.lastIndexOf(' ');
  return `${(space > most / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
}
