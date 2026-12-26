import { plainWords } from './sounds-like';
import type { Do } from './spoken';

// What makes it a talk instead of loose orders: what was done last can be done again, with something else, or bigger.

/** The same with something else. Null: it can’t be said of a thing. */
export function withOn(d: Do, ids: string[]): Do | null {
  const [id] = ids;
  if (!id) return null;
  if (d.do === 'ring' || d.do === 'pick' || d.do === 'think' || d.do === 'call') return { ...d, on: ids };
  if (d.do === 'tie' || d.do === 'uses') return d.a === id ? null : { ...d, b: id };
  if (d.do === 'draw') { const { by: _, ...rest } = d; return { ...rest, on: id }; }
  return 'on' in d ? { ...d, on: id } as Do : null;
}
/** The sentence that says the same, with … where the thing belongs. */
export function phraseOf(d: Do, name: (id: string) => string): string | null {
  switch (d.do) {
    case 'ring': return 'circle …';
    case 'sign': return d.sign === 'cross' ? 'cross out …' : d.sign === 'line under' ? 'underline …' : `draw a ${d.sign} on …`;
    case 'note': return `put a note on … saying ${d.text}`;
    case 'tie': return `connect ${name(d.a)} with …`;
    case 'keep': return 'keep …';
    case 'pick': return 'show …';
    case 'open': return 'open …';
    case 'think': return 'think about …';
    case 'drop': return 'delete …';
    default: return null;
  }
}
/** What is done once more just like that. */
export const REPEATS: ReadonlySet<Do['do']> = new Set(['draw', 'move', 'zoom', 'size']);
/** After these “it” is something new, so what comes next can only be read once that is there. */
export const MAKES: ReadonlySet<Do['do']> = new Set(['draw', 'part', 'idea', 'tie']);
export const ANOTHER = /^(?:(?:draw|add|make|put|do|give me)(?: me)? )?(?:another(?: one)?|one more(?: time)?|once more|again|it again|that again|the same(?: again| thing)?|same again)(?: one)?(?: of (?:those|them|it|that))?$|^repeat(?: that| it)?$|^try(?: it| that)? again$/;

/** What people ask for that can’t be done here, with what comes closest. `$1`: what they named. */
const CANNOT: [RegExp, string, string][] = [
  [/^(?:rename|change the name of|give (?:a new|another) name to) (.+?)(?: (?:to|as|into) .+)?$/, 'I can’t change a name here yet.', 'put a note on $1 saying it needs another name'],
  [/^(?:colou?r|paint|make|turn) (.+?) (?:in )?(?:red|blue|green|yellow|orange|purple|pink|black|white|grey|gray|brown|another colou?r)$/, 'I can’t give things a colour here.', 'circle $1'],
  [/^change the colou?r of (.+?)(?: to .+)?$/, 'I can’t give things a colour here.', 'circle $1'],
  [/^(?:copy|duplicate|clone) (.+)$/, 'I can’t copy a thing here.', 'put a note on $1 saying make one more like this'],
  [/^(?:rotate|turn|flip|mirror|tilt) (.+?)(?: around| over| left| right)?$/, 'I can’t turn things here.', 'move $1 to the right'],
];
export function cannot(read: string): { why: string; instead: string } | null {
  for (const [r, why, instead] of CANNOT) { const m = r.exec(read); if (m) return { why, instead: instead.replace('$1', m[1]!) }; }
  return null;
}

/** A name is often said inside a sentence: “it should be called Rope bridge, please”. */
export function nameOnly(text: string): string {
  const words = text.trim().split(/\s+/), read = (n: number) => plainWords(words.slice(0, n).join(' ')).join(' ');
  const LEAD = /^(?:(?:um|uh|uhm|ok|okay|well|yes|yeah|maybe|just|please|lets|let us|you can|you could|we can|we could|i would|id|i want to|it|its|it is|that|the name|name|should|must|can|could|will|is|be|call|called|named|say)(?: |$))+$/;
  // “It” can be the name itself, so the lead needs a word that names
  let at = 0;
  for (let n = 1; n < words.length; n++) { const r = `${read(n)} `; if (!LEAD.test(r)) break; if (/(?:call it|call that|called|named|name it|name is|its|it is|um|uh|uhm|maybe|yes|yeah|ok|okay|well) $/.test(r)) at = n; }
  return words.slice(at).join(' ').replace(/[,.]?\s*(?:please|thanks|thank you)[.!]?$/i, '');
}
