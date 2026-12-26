import { markOf, marksOf } from '../engine/ink';
import type { Kept } from '../engine/storm';
import type { Mark } from '../shared/ink';
import type { Handle, StormBoard } from './storm-board';

/** Whoever circles or connects an idea likes it, so it counts as kept. */
const liked = (k: Kept, ids: string[]): Kept => ({ ...k, thoughts: k.thoughts.map((t) => (ids.includes(t.id) && t.by === 'claude' && !t.asks && !t.find ? { ...t, kept: true as const } : t)) });

/** What the person draws on the ideas board: a circle round what they like, a line between two, or a drawing on one. */
export function handleInk(handle: Handle, { known, change, find, kept }: StormBoard) {
  handle('storm-mark', (project: string, said: Omit<Mark, 'id'>, round: string[]) => {
    const m = markOf({ ...said, id: '' });
    if (!m) throw Error('This line can’t be kept. Draw it again.');
    if (m.on) find(known(project), m.on);
    change(known(project), (k) => ({ ...liked(k, m.ring ? round : []), marks: marksOf([...(k.marks ?? []), m]) }));
    return m.id;
  });
  handle('storm-unmark', (project: string, ids: string[]) => {
    if (kept(known(project)).marks?.some((m) => ids.includes(m.id))) change(project, (k) => ({ ...k, marks: (k.marks ?? []).filter((m) => !ids.includes(m.id)) }));
  });
  handle('storm-tie', (project: string, a: string, b: string, on: boolean) => {
    if (find(known(project), a).id === find(project, b).id) throw Error('Draw the line to another thought.');
    change(project, (k) => {
      const rest = (k.ties ?? []).filter((t) => !(t.includes(a) && t.includes(b)));
      return on === true ? { ...liked(k, [a, b]), ties: [...rest, [a, b] as [string, string]] } : { ...k, ties: rest };
    });
  });
}
