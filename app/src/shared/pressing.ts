import { likeness, namedBy, nearest, plainWords, type Named } from './sounds-like';

// Every button on the screen can be said by its name. The list is what stands there, so the voice and the buttons can't drift apart.

/** `free`: it only shows something. `ask`: it is asked first. `hard`: a bare yes isn't enough. `hand`: a voice alone never does it. */
export type Care = 'free' | 'ask' | 'hard' | 'hand';
export interface Button extends Named { care: Care; /** It is there, but can't be pressed now. */ off?: true; /** The arrow keys that move it. */ keys?: ('left' | 'right' | 'up' | 'down')[] }

const HARD = /\b(?:delete|remove|throw|drop|erase|clear|wipe|empty|forget|for good|release|publish|deploy|launch|online|push|merge|send|share|invite|pay|buy|order|subscribe|uninstall|reset|overwrite|replace|sign out|log out|take (?:it|this|them) (?:away|out|off))\b/;
const FREE = /^(?:open|show|see|back|next|previous|hide|zoom|play|pause|fold|unfold)\b|^(?:close|cancel|not now|no thanks|more|all|settings|search|done)$/;
/** How careful to be with a button nobody marked. What it isn't sure of is asked, so a new button is never pressed by mistake. `shows`: a tab, a menu or something that folds. */
export function careOf(name: string, { hand, shows }: { hand?: boolean; shows?: boolean } = {}): Care {
  const n = plainWords(name).join(' ');
  return hand ? 'hand' : HARD.test(n) ? 'hard' : shows || FREE.test(n) ? 'free' : 'ask';
}

const small = (t: string) => plainWords(t).filter((w) => !['the', 'a', 'an', 'please'].includes(w));
/** The sentence is the name of a button, and nothing else. */
export function isNameOf(said: string, all: Button[]): Button[] {
  const s = small(said), named = (b: Button) => [b.name, ...(b.also ?? [])];
  if (!s.length) return [];
  const same = all.filter((b) => named(b).some((n) => small(n).join('') === s.join('')));
  return same.length ? same : all.filter((b) => named(b).some((n) => small(n).length === s.length && likeness(said, { id: b.id, name: n }) > 0.93));
}
/** Which button is meant after “press”: the one, a few, or the closest when none has that name. */
export function buttonFor(said: string, all: Button[]): { of: Button[]; unsure?: true } {
  const same = isNameOf(said, all), by = same.length ? same : namedBy(said, all);
  return by.length ? { of: by } : { of: nearest(said, all), unsure: true };
}
