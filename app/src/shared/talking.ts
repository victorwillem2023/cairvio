import { plainWords, type Named } from './sounds-like';
import { aboutOf, choiceOf, understand, type Do, type Heard, type Scene } from './spoken';

// One talk with Cairvio: a sentence comes in, and out comes what to do or what to ask back. It knows no window, so all of it can be tested.

export type Asks =
  | { ask: 'which'; name: string; of: Named[]; again: string; unsure?: true }
  | { ask: 'more'; say: string; again: string }
  /** `hard`: a bare yes isn't enough. */
  | { ask: 'sure'; all: Do[]; hard: boolean };
export type Next = { then: 'do'; all: Do[] } | { then: 'ask'; asks: Asks } | { then: 'none'; name: string } | { then: 'unknown' } | { then: 'let go' };

/** What can't be taken back, or goes out of Cairvio, is always asked first. */
const HARD: Do['do'][] = ['drop', 'send'], FIRST: Do['do'][] = [...HARD, 'card', 'clear'];
function weigh(h: Heard): Next {
  if (h.is === 'do') return h.all.some((d) => FIRST.includes(d.do)) ? { then: 'ask', asks: { ask: 'sure', all: h.all, hard: h.all.some((d) => HARD.includes(d.do)) } } : { then: 'do', all: h.all };
  if (h.is === 'which') return { then: 'ask', asks: { ask: 'which', name: h.name, of: h.of, again: h.again, ...(h.unsure ? { unsure: true } : {}) } };
  if (h.is === 'more') return { then: 'ask', asks: { ask: 'more', say: h.ask, again: h.again } };
  return h.is === 'none' ? { then: 'none', name: h.name } : { then: 'unknown' };
}
/** `waits`: what Cairvio asked last, when that isn't answered yet. */
export function next(text: string, s: Scene, waits: Asks | null): Next {
  const h = understand(text, s), said = h.is === 'do' && h.all.length === 1 ? h.all[0]! : null;
  if (waits && said?.do === 'no') return { then: 'let go' };
  if (waits?.ask === 'sure' && said?.do === 'yes') return !waits.hard || said.sure ? { then: 'do', all: waits.all } : { then: 'ask', asks: waits };
  if (waits?.ask === 'which') {
    const one = waits.unsure && waits.of.length === 1 && said?.do === 'yes' ? waits.of[0]!.id : choiceOf(text, waits.of);
    if (one) return pick(one, s, waits);
  }
  // an answer can be anything, so only a clear order goes before it
  if (waits?.ask === 'more' && !(said && ['undo', 'off', 'help', 'clear'].includes(said.do))) { const again = weigh(understand(waits.again.replace('…', text), s)); if (again.then !== 'unknown') return again; }
  // words that mean nothing leave a question standing: they were most likely the answer, misheard
  return waits && waits.ask !== 'more' && h.is === 'unknown' ? { then: 'ask', asks: waits } : weigh(h);
}
/** One of the names was meant. */
export const pick = (id: string, s: Scene, waits: Extract<Asks, { ask: 'which' }>): Next => (s.places.some((p) => p.id === id) ? { then: 'do', all: [{ do: 'go', to: id }] } : weigh(understand(waits.again.replace('…', 'it'), { ...s, picked: [], last: [id] })));
export const lastOf = (all: Do[], was: string[]) => all.map(aboutOf).findLast((x) => x.length) ?? was;
/** So short that it is mostly a cough or a hum. */
export const isNothing = (text: string) => { const w = plainWords(text); return !w.length || (w.length === 1 && /^(?:um+|uh+|hm+|mm+|ah|oh|eh|the|a|you|so|and)$/.test(w[0]!)); };
