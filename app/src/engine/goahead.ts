import type { Item } from '../shared/types';
import { agreed, asksToBuild } from './ask';

/** The line about the kind of work, that a plan closes with. */
export const KIND = /^[\s>*_#-]*kind of work[*_\s]*:[*_\s]*([^\n]+)/im;

/** A yes to go on, with nothing against it: "yes, but smaller" first gives another plan. */
const goes = (text: string) => agreed(text, false) && !/\bbut\b|\bmaar\b|\?/i.test(text);
const before = (items: Item[], at: number) => items.slice(0, at).findLast((it) => it.kind === 'say' || it.kind === 'plan');

/** The person said yes to something the agent proposed, somewhere in this talk. */
export const saidYes = (items: Item[]) => items.some((it, i) => it.kind === 'you' && goes(it.text) && before(items, i));

/** What the person said last is the yes to build a plan, also to one the agent wrote as plain words. Not a yes to something small on the way. */
export function startsBuild(items: Item[]): boolean {
  const at = items.findLastIndex((it) => it.kind === 'you'), said = items[at], asked = at < 0 ? undefined : before(items, at);
  if (said?.kind !== 'you' || !goes(said.text)) return false;
  return asked?.kind === 'plan' ? asked.state !== 'older' : asked?.kind === 'say' && (KIND.test(asked.text) || Boolean(asksToBuild(asked.text)));
}
