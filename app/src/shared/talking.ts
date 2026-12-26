import { careOf } from './offers';
import { likeness, plainWords, type Named } from './sounds-like';
import { aboutOf, choiceOf, understand, type Do, type Heard, type Scene } from './spoken';
import { nameOnly } from './spoken-more';
import { pressed } from './spoken-press';

// One talk with Cairvio: a sentence comes in, and out comes what to do or what to ask back. It knows no window, so all of it can be tested.

/** `rest`: what was said behind it, still to do. */
export type Asks = { rest?: string } & (
  | { ask: 'which'; name: string; of: Named[]; again: string; unsure?: true; /** Nothing has that name, so this is all there is. */ none?: true }
  | { ask: 'more'; say: string; again: string }
  /** `hard`: a bare yes isn't enough. */
  | { ask: 'sure'; all: Do[]; hard: boolean; /** What was most likely said. */ say?: string }
  /** A question in the words of the model that read it. The answer is read together with it. */
  | { ask: 'open'; say: string; of: Named[] }
  /** Nobody knows what to do with it: then the person says so. `about`: what they named in it. */
  | { ask: 'free'; text: string; about?: string });
export type Next = { then: 'do'; all: Do[]; rest?: string } | { then: 'ask'; asks: Asks } | { then: 'none'; name: string } | { then: 'cannot'; why: string; instead?: string } | { then: 'unknown' } | /** One step of several: the rest can still be done. */ { then: 'missed'; step: string; why?: string; rest: string } | { then: 'let go'; rest?: string } | /** These words are said for the person who presses them. */ { then: 'say'; text: string };

/** What can't be taken back, or goes out of Cairvio, is always asked first. What was only drawn comes back with one press. */
const HARD: Do['do'][] = ['drop', 'send'], FIRST: Do['do'][] = [...HARD, 'card', 'clear', /* it uses the person's plan, and can change the project */ 'try'];
/** One line on the map. What somebody wrote, or more than one at once, is asked. */
const isMark = (d: Do, s: Scene) => d.do === 'drop' && s.things.find((t) => t.id === d.on)?.sort === 'mark';
const isDrawn = (d: Do, s: Scene, all: Do[]) => isMark(d, s) && all.filter((x) => x.do === 'drop').length === 1 && s.things.find((t) => d.do === 'drop' && t.id === d.on)?.kind !== 'note';
const isHard = (d: Do, s: Scene) => (HARD.includes(d.do) && !isMark(d, s)) || careFor(d, s) === 'hard';
/** A button or offer nobody knows any more is asked too. */
const careFor = (d: Do, s: Scene) => {
  if (d.do === 'press') return s.buttons?.find((b) => b.id === d.on)?.care ?? 'ask';
  if (d.do === 'use') { const o = s.offers?.find((x) => x.full === d.name); return o ? careOf(o) : 'hard'; }
  return 'free';
};
const withRest = <T extends object>(x: T, rest?: string): T => (rest ? { ...x, rest } : x);
/** So few that all of them can be shown. */
const FEW = 5;
function weigh(h: Heard, s: Scene, text = ''): Next {
  if (h.is === 'do') { const asks = h.all.filter((d) => (FIRST.includes(d.do) && !isDrawn(d, s, h.all)) || (d.do === 'window' && d.to === 'close') || ((d.do === 'press' || d.do === 'use') && careFor(d, s) !== 'free') || (d.do === 'set' && s.settings?.some((x) => x.id === d.what && x.first))); return asks.length ? { then: 'ask', asks: withRest({ ask: 'sure' as const, all: h.all, hard: asks.some((d) => isHard(d, s)) }, h.rest) } : withRest({ then: 'do' as const, all: h.all }, h.rest); }
  if (h.is === 'guess') return { then: 'ask', asks: withRest({ ask: 'sure' as const, all: h.all, hard: h.all.some((d) => isHard(d, s)), ...(h.say ? { say: h.say } : {}) }, h.rest) };
  if (h.is === 'which') return { then: 'ask', asks: withRest({ ask: 'which' as const, name: h.name, of: h.of, again: h.again, ...(h.unsure ? { unsure: true as const } : {}) }, h.rest) };
  if (h.is === 'more') return { then: 'ask', asks: withRest({ ask: 'more' as const, say: h.ask, again: h.again }, h.rest) };
  // only what really can be done is offered instead
  if (h.is === 'cannot') return !h.instead ? { then: 'cannot', why: h.why } : understand(h.instead, s).is === 'do' ? { then: 'cannot', why: h.why, instead: h.instead } : { then: 'ask', asks: { ask: 'free', text } };
  if (h.is === 'missed') { const { is: _is, ...m } = h; return { then: 'missed', ...m }; }
  if (h.is === 'none') {
    const near = s.things.filter((t) => t.sort !== 'mark').map((t) => ({ t, is: likeness(h.name, t) })).sort((a, b) => b.is - a.is).map((x) => x.t);
    return h.again && near.length ? { then: 'ask', asks: { ask: 'which', name: h.name, of: near.slice(0, FEW), again: h.again, unsure: true, none: true } } : { then: 'none', name: h.name };
  }
  return plainWords(text).length < 2 ? { then: 'unknown' } : { then: 'ask', asks: { ask: 'free', text, ...('about' in h && h.about ? { about: h.about } : {}) } };
}
/** What a model picked from the list goes the same way as what a script understood: what can't be taken back is asked first. */
export const weighed = (all: Do[], s: Scene): Next => weigh({ is: 'do', all }, s);
const LEAD = '(?:(?:yes|yeah|no|ok|okay|please|just|then|well|uh|um|you can|lets) )*', TAIL = '(?: (?:please|then|thanks|for now))*';
const KEEP = new RegExp(`^${LEAD}(?:(?:keep|save|store|hang|put|write|leave)(?: (?:it|that|this))?(?: (?:up|down))?(?: (?:as|on|with)(?: an?| the| my)?(?: ideas?| map| board| note| ideas board))?|(?:as )?an idea|(?:the )?(?:first|1|one)(?: one)?|(?:its|make it) an idea)${TAIL}$`);
const TYPE = new RegExp(`^${LEAD}(?:(?:type|dictate)(?: (?:it|that|this))?|(?:put|add|write) (?:it|that|this)(?: (?:in|into|to)(?: the| my)? (?:message|box|message box|prompt|prompt box|chat))|(?:the )?(?:second|2|two|last)(?: one)?|(?:in |to )?(?:the |my )?prompt)${TAIL}$`);
const WANTS_TEXT = /^(?:type|new idea|make a card|ask) |saying …$/;
/** What somebody answers when Cairvio didn't know what to do with their words. */
function freed(text: string, waits: Extract<Asks, { ask: 'free' }>): Next | null {
  const t = plainWords(text).join(' ');
  return TYPE.test(t) ? { then: 'do', all: [{ do: 'type', text: waits.text }] } : KEEP.test(t) ? { then: 'do', all: [{ do: 'idea', text: waits.text }] } : null;
}
/** `waits`: what Cairvio asked last, when that isn't answered yet. It is read as an answer first, and stays until it is answered or sent away. */
export function next(text: string, scene: Scene, waits: Asks | null): Next {
  // “it” is what the question is about
  const about = waits?.ask === 'free' && waits.about ? [waits.about] : null, s = about ? { ...scene, picked: [], last: about } : scene;
  const h = understand(text, s), said = h.is === 'do' && h.all.length === 1 && !h.rest ? h.all[0]! : null, after = (n: Next): Next => (waits?.rest && (n.then === 'do' ? !n.rest : false) ? { ...n, rest: waits.rest } as Next : n.then === 'ask' && waits?.rest && !n.asks.rest ? { then: 'ask', asks: { ...n.asks, rest: waits.rest } } : n);
  if (waits && (said?.do === 'no' || /^\s*not now[.!]?\s*$/i.test(text))) return withRest({ then: 'let go' as const }, waits.rest);
  if (waits?.ask === 'free') { const f = freed(text, waits); if (f) return f; }
  if (waits?.ask === 'sure' && said?.do === 'yes') return !waits.hard || said.sure ? after({ then: 'do', all: waits.all }) : { then: 'ask', asks: waits };
  if (waits?.ask === 'which') {
    const one = waits.unsure && waits.of.length === 1 && said?.do === 'yes' ? waits.of[0]!.id : choiceOf(text, waits.of) ?? choiceOf(nameOnly(text), waits.of);
    if (one) return pick(one, s, waits);
    // the right one wasn’t among those that came close
    const other = waits.unsure && !said ? understand(waits.again.replace('…', nameOnly(text)), s) : null;
    if (other?.is === 'do') return after(weigh(other, s));
  }
  // “no, circle the map”: the question goes, and what comes behind the no is what they want
  const no = waits ? /^\s*(?:no|nope|never mind|not that)[,.!]?\s+(.+)$/i.exec(text) : null;
  if (no && h.is !== 'do') { const instead = next(no[1]!, s, waits); if (instead.then === 'do' || (instead.then === 'ask' && instead.asks !== waits && instead.asks.ask !== 'free')) return instead; }
  // where a text is asked for, an answer can be anything, so only a few orders go before it. Where a name is asked for, a whole order is no name
  const another = h.is === 'do' && h.all[0]!.do === 'call' && waits?.ask === 'more' && /^ask /.test(waits.again);
  const orders = another || h.is === 'do' && (h.all.length === 1 && !h.rest && ['undo', 'off', 'help', 'clear'].includes(h.all[0]!.do) || (waits?.ask === 'more' && !WANTS_TEXT.test(waits.again) && !['go', 'pick', 'yes', 'no'].includes(h.all[0]!.do)));
  if (waits?.ask === 'more' && !orders) { const again = weigh(understand(waits.again.replace('…', nameOnly(text)), s), s); if (again.then !== 'unknown' && !(again.then === 'ask' && again.asks.ask === 'free')) return after(again); }
  // words that mean nothing leave a question standing: they were most likely the answer, misheard
  return waits && waits.ask !== 'more' && waits.ask !== 'free' && (h.is === 'unknown' || h.is === 'none') ? { then: 'ask', asks: waits } : weigh(h, s, text);
}
/** One of the names was meant. */
export function pick(id: string, s: Scene, waits: Extract<Asks, { ask: 'which' }>): Next {
  if (s.places.some((p) => p.id === id)) return withRest({ then: 'do' as const, all: [{ do: 'go' as const, to: id }] }, waits.rest);
  const button = s.buttons?.find((b) => b.id === id);
  if (button) { const n = weigh(pressed(button), s); return n.then === 'ask' ? { then: 'ask', asks: withRest(n.asks, waits.rest) } : n; }
  // the other names in the sentence stay what they were, so only this one is “it”
  const n = weigh(understand(waits.again.replace('…', 'it'), { ...s, picked: [], last: [id] }), s);
  return n.then === 'ask' ? { then: 'ask', asks: withRest(n.asks, waits.rest) } : n.then === 'do' ? withRest(n, n.rest ?? waits.rest) : n;
}
export const lastOf = (all: Do[], was: string[]) => all.map(aboutOf).findLast((x) => x.length) ?? was;
/** So short that it is mostly a cough or a hum. */
export const isNothing = (text: string) => { const w = plainWords(text); return !w.length || (w.length === 1 && /^(?:um+|uh+|hm+|mm+|ah|oh|eh|the|a|you|so|and)$/.test(w[0]!)); };
/** Said between two orders, to nobody. When a question stands open it can be the answer, so then it counts. */
export const isFiller = (text: string) => /^(?:(?:ok|okay|yes|yeah|yep|right|all right|alright|well|so|now|good|great|nice|cool|perfect|thanks|thank you|um|uh|hmm|mm|oh|ah|let me see|lets see|hello|hi|hey) ?)+$/.test(plainWords(text).join(' '));
