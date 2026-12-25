import { FIX } from './second';
import { FIX_RAN, MEANT_RAN, PARTS, UNDO_RAN } from './behave';
import { STRONGER } from './guards';
import { FIX_TRY } from './trying';
import { CHANGED } from './ways';
import { CORRECTED, ownLines } from './brief';
import { OTHERWISE } from './decided';
import type { Brief, Choice, Item, Point, Question, Swap } from '../shared/types';

/** What the person asked for, in the order they said it: their own words and the plan they approved. */
export function askedFor(title: string, items: Item[], kept: string[], swaps: Pick<Swap, 'point' | 'to'>[] = [], brief?: Brief): string {
  const last = items.findLast((it) => it.kind === 'you' && it.text === CORRECTED);
  const said = items.flatMap((it) => {
    if (it.kind === 'you' && it.text === CORRECTED) return it === last && brief?.own?.length ? [`${PARTS.you}${ownLines(brief)}`] : [];
    if (it.kind === 'you' && it.text !== CHOSE && it.text !== OTHERWISE && it.text !== FIX && it.text !== CHANGED && it.text !== FIX_TRY && it.text !== STRONGER && it.text !== FIX_RAN && it.text !== UNDO_RAN && it.text !== MEANT_RAN && it.text !== MISSED && it.text !== REVIEWED) return [`${PARTS.you}${it.text}`];
    if (it.kind === 'plan' && it.state === 'approved') return [`${PARTS.plan}${it.text}`];
    return [];
  });
  const changed = swaps.map((s) => `- Instead of “${s.point}”: ${s.to}`);
  return [`${PARTS.card}${title}`, ...said, ...(changed.length ? [`${PARTS.swaps}${changed.join('\n')}`] : []), ...(kept.length ? [`${PARTS.kept}${kept.map((k) => `- ${k}`).join('\n')}`] : [])].join('\n\n');
}

/** Said when the plan misses something the person asked. What it is stands in a file, because an agent put it in these words. */
export const REVIEWED = 'Not yet. I went through the plan and want some of it differently. Put that in the plan, and show me the whole plan again before you build.';
export const MISSED = 'I asked for something that the plan doesn’t have. Put it in the plan, and show me the whole plan again before you build.';

/** Said when every difference has an answer. What to do stands in a file, because another agent wrote the words in it. */
export const CHOSE = 'I looked at where the code and my request differ. Do what I chose for each point.';

const ASKS: Record<Exclude<Point['state'], 'same'>, [title: string, asked: string, code: string]> = {
  differs: ['The code does something else. Which one is right?', 'Change the code', 'The code is right'],
  missing: ['This is not in the code yet. Do you still want it?', 'Build it', 'Leave it out'],
  extra: ['You didn’t ask for this. Do you want it?', 'Take it out', 'Keep it'],
};
export const labels = (p: Point): [asked: string, code: string] => (p.state === 'same' ? ['', ''] : [ASKS[p.state][1], ASKS[p.state][2]]);

export const open = (points: Point[]) => points.filter((p) => p.state !== 'same' && !p.right);

export function differs(points: Point[], id: string): Question | null {
  const all = points.filter((p) => p.state !== 'same');
  const point = all.find((p) => !p.right);
  if (!point || point.state === 'same') return null;
  const [title, asked, code] = ASKS[point.state];
  const choices: Choice[] = [{ key: 'asked', label: asked }, { key: 'code', label: code }];
  return { kind: 'differs', id: `${id}-${all.indexOf(point)}`, title, point, nth: all.indexOf(point) + 1, of: all.length, choices };
}

/** The person's choices as a file. `record`: where the outcome has to be written down when the code stays. */
export function choices(points: Point[], record: string): string {
  return JSON.stringify(points.filter((p) => p.right).map((p) => ({
    asked: p.asked || '(nothing)', theCodeDoes: p.does || '(nothing)', ...(p.where ? { where: p.where } : {}),
    choice: p.right === 'asked'
      ? { differs: 'Change the code so it does what was asked.', missing: 'Build it.', extra: 'Take it out of the code.', same: '' }[p.state]
      : `Leave the code as it is, and make ${record} say so.`,
  })), null, 2);
}

/** What the person accepted, in the words of the code's side, so the next reading doesn't bring it up again. */
export const accepted = (points: Point[]) => points.filter((p) => p.right === 'code').map((p) => p.does || `Not needed: ${p.asked}`);
