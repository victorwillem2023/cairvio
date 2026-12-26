import { plainWords } from './sounds-like';

// Where one step of a sentence ends and the next begins: “draw a boat, then make it bigger, and zoom out”.

/** `sure`: a full stop or a word like “then”, so it can hardly be part of a name. */
export interface Bound { to: number; from: number; ends: boolean; sure: boolean }
const LEAD = /^(?:(?:and|then|also|after that|after this|afterwards?|next(?! to\b)|finally|lastly|um|uh)(?: |$))+/;
/** These join by themselves. “Next” and “finally” can be part of a name, so those need a pause before them. */
const JOINS = /^(?:and|then|after that)(?: |$)/, SURE = /(?:^| )(?:then|after|afterwards?|next|finally|lastly)(?: |$)/;
const POLITE = /^(?:(?:ok|okay|yes|yeah|yep|no|nope|hey|hi|hello|so|well|um|uh|uhm|now|please|cairvio|and|then|first) ?)+$/;
/** `starts`: whether an order can begin at that word. It is only asked when nothing else says so. */
export function boundsOf(said: string[], read: string[], starts: (from: number) => boolean): Bound[] {
  const found: Bound[] = [];
  for (let i = 1; i < read.length; i++) {
    // “yes, delete it” and “okay, can you …”: nothing was asked for yet
    if (POLITE.test(read.slice(0, i).join(' '))) continue;
    const ends = /[.!?]$/.test(said[i - 1]!), pause = ends || /[,;:–—]$/.test(said[i - 1]!), after = read.slice(i).join(' ');
    if (!pause && !JOINS.test(after)) continue;
    const lead = LEAD.exec(after)?.[0].trim() ?? '', from = i + (lead ? lead.split(' ').length : 0), sure = ends || SURE.test(lead);
    if (from >= read.length || (!sure && !starts(from))) continue;
    found.push({ to: i, from, ends, sure });
    i = from;
  }
  return found;
}
/** Without the step before it nobody knows what this one is about. */
export const leans = (step: string) => /\b(?:it|that one|this|them|those|another|same|again|one more)\b/.test(plainWords(step).join(' '));
/** A step as it is said back: without the comma or the full stop behind it. */
export const bareStep = (step: string) => step.trim().replace(/[\s.,;:!?–—]+$/, '');
/** What wasn't done, and why. */
export interface Missed { step: string; why?: string; leans?: true }
export const missedSays = (all: Missed[]) => all.map(({ step, why, leans: on }) => (why ? why : on ? `“${bareStep(step)}” is about that step, so I left it too` : `I didn’t understand “${bareStep(step)}”, so I left that out`));
