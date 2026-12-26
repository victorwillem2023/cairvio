import { plainWords } from './sounds-like';
import { understand, type Do, type Scene } from './spoken';

// A few short orders are so plain that nobody has to think about them: every word is accounted for, and every name is exactly one that stands on the screen.
// Those are done at once. Anything else, also when it is only almost the same, goes to Claude, who also knows what is meant by it.

const FILL = 'the a an please can could you we now uh um me for to on it that this here'.split(' ');
const WORDS: Partial<Record<Do['do'], string>> = {
  ring: 'circle encircle ring around draw', pick: 'show select find where is', zoom: 'zoom in out closer further away show everything all', size: 'make bigger smaller larger much bit', go: 'go open take back page session settings project', open: 'open page of', enter: 'inside into go', leave: 'go up one layer back',
  tie: 'connect link tie with and', sign: 'draw star cross tick heart arrow question mark underline out line under check square put', drop: 'delete remove drop away take throw', undo: 'undo', help: 'help what say i', off: 'stop listening',
};
/** “draw a sailing boat” and nothing behind it. */
const DRAW = /^(?:(?:please|now|uh|um|can you|could you) )*draw (?:me )?(?:a|an) ((?:[a-z]+ ){0,2}[a-z]+)$/, MORE = /\b(?:and|then|on|in|at|near|next|beside|under|above|over|to|from|with|that|between|around|which|for|another|of|by|it|out)\b/;

export function surely(text: string, s: Scene): Do[] | null {
  const said = plainWords(text), whole = said.join(' '), draw = DRAW.exec(whole)?.[1], h = understand(text, s);
  if (h.is !== 'do' || h.rest || h.all.length !== 1) return null;
  const d = h.all[0]!;
  if (d.do === 'draw') return draw && !MORE.test(draw) && !d.on && !d.by ? [d] : null;
  const known = WORDS[d.do];
  if (!known) return null;
  const all = [...s.things, ...s.places], ids = Object.entries(d).flatMap(([k, v]) => (k === 'do' ? [] : Array.isArray(v) ? v as string[] : [v as string])).filter((id) => all.some((x) => x.id === id));
  let left = ` ${whole} `;
  for (const id of ids) {
    const at = all.find((x) => x.id === id)!, name = [at.name, ...(at.also ?? [])].map((n) => plainWords(n).join(' ')).filter((n) => n && left.includes(` ${n} `)).sort((a, b) => b.length - a.length)[0];
    if (!name) { // “it” is only sure when there is one thing it can be
      if (/ (?:it|that|this) /.test(left) && new Set([...s.picked, ...s.last]).size === 1) continue;
      return null;
    }
    // a page and a part can have the same name, and there can be two boats
    if (all.some((x) => x.id !== id && [x.name, ...(x.also ?? [])].some((n) => plainWords(n).join(' ') === name))) return null;
    left = left.replace(` ${name} `, ' ');
  }
  const may = new Set([...FILL, ...known.split(' ')]);
  return left.split(' ').filter(Boolean).every((w) => may.has(w)) ? [d] : null;
}
