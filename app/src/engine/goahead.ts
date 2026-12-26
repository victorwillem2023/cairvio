import type { Item, Offered } from '../shared/types';
import { agreed, asksToBuild } from './ask';

/** The line about the kind of work, that a plan closes with. */
export const KIND = /^[\s>*_#-]*kind of work[*_\s]*:[*_\s]*([^\n]+)/im;

/** A yes to go on, with nothing against it: "yes, but smaller" first gives another plan. */
const goes = (text: string, offered?: Offered | string) => agreed(text, false, offered);
const before = (items: Item[], at: number) => items.slice(0, at).findLast((it) => it.kind === 'say' || it.kind === 'plan');

/** The person said yes to something the agent proposed, somewhere in this talk. */
export const saidYes = (items: Item[]) => items.some((it, i) => {
  if (it.kind !== 'you') return false;
  const asked = before(items, i);
  return Boolean(asked) && goes(it.text, asked!.offered ?? asked!.text);
});

/** What the person said last is the yes to build a plan, also to one the agent wrote as plain words. Not a yes to something small on the way. */
export function startsBuild(items: Item[]): boolean {
  const at = items.findLastIndex((it) => it.kind === 'you'), said = items[at], asked = at < 0 ? undefined : before(items, at);
  if (said?.kind !== 'you' || !asked || !goes(said.text, asked.offered ?? asked.text)) return false;
  return asked.kind === 'plan' ? asked.state !== 'older' : asked.kind === 'say' && (KIND.test(asked.text) || Boolean(asksToBuild(asked.text)) || closesOnPlan(asked.text));
}
/** It ends on its plan, in words no button was found for. A plan that still has to be written is another matter. */
function closesOnPlan(text: string): boolean {
  const end = (text.split(/needed from you:/i).at(1) ?? text.trim().split(/\n\s*\n/).at(-1)!).toLowerCase();
  return /\b(?:this|the|my) (?:short )?plan\b/.test(end) && !/\b(?:writ|mak|draft|finish|chang|rework|updat|start(?:ing)? (?:on|with))\w* (?:you )?(?:this|the|my) (?:short )?plan\b/.test(end);
}
