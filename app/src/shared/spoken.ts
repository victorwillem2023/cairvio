import type { WindowDoes } from './hear';
import type { Fitting, Listed } from './offers';
import { wantsSet, type Setting } from './spoken-set';
import { asksClear } from './clear';
import { teamOrder } from './spoken-team';
import type { Button } from './pressing';
import { asksPress, namesButton } from './spoken-press';
import { boundsOf, type Bound } from './spoken-steps';
import { ANOTHER, cannot, MAKES, phraseOf, REPEATS, withOn } from './spoken-more';
import { likeness, namedBy, nearest, plainWords, type Named } from './sounds-like';

/** What a sentence asks for. A script decides that, so it costs nothing and does the same every time. */
export const SIGNS = ['cross', 'line under', 'star', 'heart', 'tick', 'question mark', 'arrow', 'square', 'circle'] as const;
export type Sign = (typeof SIGNS)[number];
export type Way = 'left' | 'right' | 'up' | 'down';
export type Do =
  | { do: 'go'; to: string } | { do: 'idea' | 'card' | 'type'; text: string } | { do: 'note'; on: string; text: string } | { do: 'part'; kind: string; text: string }
  | { do: 'ring' | 'pick' | 'think'; on: string[] } | { do: 'tie'; a: string; b: string } | { do: 'sign'; sign: Sign; on: string } | { do: 'draw'; text: string; /** What it is, without its colours. */ name?: string; on?: string; /** Beside it, on a free spot. */ by?: string }
  | { do: 'keep' | 'drop' | 'open' | 'enter' | 'mine'; on: string } | { do: 'size'; on: string; to: 'bigger' | 'smaller' } | { do: 'into'; on: string; to: string } | { do: 'uses'; a: string; b: string } | { do: 'move'; on: string; to: { way: Way } | { by: string } }
  | /** The window itself: bigger, away, the whole screen. */ { do: 'window'; to: WindowDoes }
  | /** A drawing goes somewhere else, or back to how it was. */ { do: 'drawing'; on: string; to: 'save' | 'prompt' | 'page' | 'open page' | 'earlier' | 'later' }
  | /** Draws a drawing again, better or different. */ { do: 'again'; on: string; text?: string }
  | { do: 'colour'; on: string; hue: string; name: string; /** Only this part of the drawing. */ part?: string }
  | /** An agent with tools works it out in the background. */ { do: 'try'; text: string } | /** What they think of Cairvio itself, or miss in it. */ { do: 'remark'; text: string }
  | { do: 'set'; what: string; to: string } | { do: 'press'; on: string } | /** Moves what takes the arrow keys. */ { do: 'nudge'; on: string; way: Way; times?: string } | /** Writes in a field on the page, or sets a slider. */ { do: 'fill'; on: string; text: string } | { do: 'zoom'; to: 'in' | 'out' | 'all' } | { do: 'send' | 'undo' | 'off' | 'help' | 'no' | 'leave' | 'look' | /** Empties the box with words. */ 'clear' } | { do: 'yes'; /** With what it is about: a yes alone is too easily misheard for what can't be taken back. */ sure?: true }
  /** An agent is called by its role. `on`: what it is about, empty when nothing was named or picked. */
  | { do: 'call'; role: string; text: string; on: string[] }
  /** Somebody new in the team, from what was said about them. */
  | { do: 'agent'; text: string } | { do: 'staff'; role: string; to: 'pause' | 'wake' | 'out' | 'rename'; name?: string }
  /** An offer from a page, plugin or connected program. */
  | { do: 'use'; name: string; fields: Record<string, unknown> };
export interface Field { id: string; name: string; now: string; /** For a number: what it can be. */ between?: string }
/** `again`: the sentence that would say the same with the missing part in it, `…` where it belongs. */
export type Heard =
  /** `rest`: what comes after it in the same sentence, to be read once this is done. It is never dropped without a word. */
  | { is: 'do'; all: Do[]; rest?: string }
  | { is: 'which'; name: string; of: Named[]; again: string; /** Nothing has that name; these come closest. */ unsure?: true; rest?: string }
  | { is: 'more'; ask: string; again: string; rest?: string }
  /** Probably this, so it is asked. */
  | { is: 'guess'; all: Do[]; /** The sentence it most likely was. */ say?: string; rest?: string }
  | { is: 'none'; name: string; /** The sentence with … where another name goes. */ again?: string }
  /** It is clear what they want, and it can’t be done here. */
  | { is: 'cannot'; why: string; instead?: string }
  /** One step of several means nothing, and what comes after it does. */
  | { is: 'missed'; step: string; why?: string; rest: string }
  /** `about`: something here that they did name. */
  | { is: 'unknown'; about?: string };
export interface Scene {
  things: Named[]; places: Named[]; roles: Named[];
  /** Everybody in the team, also who is paused and can't be called now. */
  staff?: Named[];
  /** The groups a new part can go in. */
  kinds?: Named[];
  /** What is picked now, and what the last sentence was about: “it”. */
  picked: string[]; last: string[];
  /** What can be set out loud. */
  settings?: Setting[];
  /** What can be pressed in the window now. */
  buttons?: Button[]; fields?: Field[]; /** The text of the page, to answer questions about it. */ reads?: string;
  /** What was done last, for “another one”. */
  before?: Do | null;
  /** What came to stand there last, however much was done with it since. */
  made?: Do;
  /** What pages, plugins and connected programs offer at this moment. */
  offers?: Listed[]; others?: Fitting['others'];
}

/** The words as they were said, and beside them how they are read. Both have the same places, so a part of one is that part of the other. */
interface Line { said: string[]; read: string[] }
const lineOf = (text: string): Line => { const said = text.trim().split(/\s+/).filter((w) => plainWords(w).length); return { said, read: said.map((w) => plainWords(w).join('')) }; };
const cut = (l: Line, from: number, to = l.said.length): Line => ({ said: l.said.slice(from, to), read: l.read.slice(from, to) });
/** A name or a title: it doesn’t end in the full stop that the speech model puts behind every sentence. */
const titleOf = (l: Line) => wordsOf(l).replace(/(?<!\.)\.$/, '');
const wordsOf = (l: Line) => { const t = l.said.join(' ').replace(/^[,;:.\-–—\s]+|[,;:\s]+$/g, ''); return t ? t[0]!.toUpperCase() + t.slice(1) : ''; };
const reads = (l: Line) => l.read.join(' ');

const BEFORE = /^(?:ok|okay|hey|hi|hello|hello there|good (?:morning|afternoon|evening)|so|well|um|uh|uhm|please|now|and|then|also|after that|after this|afterwards?|next(?! to\b)|finally|lastly|first(?! one\b)|first of all|just|yeah|cairvio|kairvio|can you|could you|would you|will you|i want you to|i would like you to|i d like you to|id like you to|i want to|i would like to|id like to|lets|let us|go ahead and)\s+(?=\S)/;
const AFTER = /\s+(?:please|thanks|thank you|for me|now|yeah|ok|okay|right|you know)$/;
/** Without what is only polite. The last words stay when they can be part of a text. */
function bare(l: Line): Line {
  for (let m = BEFORE.exec(reads(l)); m; m = BEFORE.exec(reads(l))) l = cut(l, m[0].trim().split(' ').length);
  return l;
}
const closed = (l: Line) => { for (let m = AFTER.exec(reads(l)); m; m = AFTER.exec(reads(l))) l = cut(l, 0, l.read.length - m[0].trim().split(' ').length); return l; };

/** Tries a pattern on how it is read, and gives the parts back as they were said. */
function parts(l: Line, r: RegExp): Line[] | null {
  const m = new RegExp(r.source, 'd').exec(reads(l));
  if (!m) return null;
  const at = (n: number) => (n ? reads(l).slice(0, n).trim().split(' ').filter(Boolean).length : 0);
  return m.indices!.slice(1).map((i) => (i ? cut(l, at(i[0]), at(i[1])) : { said: [], read: [] }));
}

const many = (name: string) => plainWords(name).length;
const longest = (roles: Named[]) => Math.max(2, ...roles.flatMap((r) => [r.name, ...(r.also ?? [])].map(many)));
/** Whose name the first `n` words are. A longer name isn't said yet by then: “level” alone calls no level designer. */
const calledBy = (l: Line, n: number, roles: Named[]) => roles.flatMap((r) => { const [name, ...also] = [r.name, ...(r.also ?? [])].filter((x) => many(x) <= n); return name ? [{ r, is: likeness(l.read.slice(0, n).join(' '), { ...r, name, also }) }] : []; }).sort((a, b) => b.is - a.is)[0];
const IT = /^(?:it|that|this|this one|that one|these|them|those|these two|both|both of them|the same one|here)$/;
const bareName = (l: Line) => l.said.join(' ').replace(/[.,!?]+$/, '');
type Found = { ids: string[] } | Exclude<Heard, { is: 'do' }>;
/** Where it is adds nothing to a name: all of it is on the screen. */
const PLACE = /(?: (?:that is|thats|which is|you (?:just )?(?:drew|made)|i (?:just )?(?:drew|made)))?(?: (?:on|in|at|from) (?:the |my |this |our )?(?:screen|map|board|canvas|page|wall)| (?:over |right )?(?:here|there)| that (?:you|i) (?:just )?(?:drew|made)| you (?:just )?(?:drew|made)| i (?:just )?(?:drew|made))$/;
/** Only what stands there by itself: a group and a drawing aren’t part of “everything”. */
const plain = (s: Scene) => s.things.filter((t) => !t.sort);
/** Something drawn can be moved, sized, thrown away and connected. All else is about parts. */
const noMarks = (s: Scene): Scene => { const no = new Set(s.things.filter((t) => t.sort === 'mark').map((t) => t.id)); return no.size ? { ...s, things: s.things.filter((t) => !no.has(t.id)), picked: s.picked.filter((x) => !no.has(x)), last: s.last.filter((x) => !no.has(x)) } : s; };
/** Which things are meant: “it”, one name, or several with “and” between them. */
function things(l: Line, s: Scene, again: (name: string) => string): Found {
  const name = reads(l);
  if (IT.test(name)) { const ids = s.picked.length ? s.picked : s.last; return ids.length ? { ids } : { is: 'more', ask: 'Which one?', again: again('…') }; }
  if (/^(?:everything|all of them|all ideas|all the ideas)$/.test(name)) return { ids: plain(s).map((t) => t.id) };
  const one = namedBy(name, s.things), where = PLACE.exec(name);
  // “the what you do group”
  if (!one.length && l.read.length > 1 && /^(?:group|part|card|drawing|box|one)$/.test(l.read.at(-1)!)) { const f = things(cut(l, 0, l.read.length - 1), s, again); if ('ids' in f) return f; }
  if (one.length !== 1 && where) { const f = things(cut(l, 0, name.slice(0, where.index).split(' ').length), s, again); if ('ids' in f || f.is === 'which') return f; }
  const and = l.read.flatMap((w, i) => (w === 'and' && i && i < l.read.length - 1 ? [i] : []));
  for (const i of and) {
    const [a, b] = [things(cut(l, 0, i), s, (n) => again(`${n} and ${cut(l, i + 1).said.join(' ')}`)), things(cut(l, i + 1), s, (n) => again(`${cut(l, 0, i).said.join(' ')} and ${n}`))];
    if ('ids' in a && 'ids' in b) return { ids: [...new Set([...a.ids, ...b.ids])] };
    if (one.length !== 1 && 'is' in a && a.is === 'which' && !('is' in b && b.is === 'none')) return a;
    if (one.length !== 1 && 'is' in b && b.is === 'which' && 'ids' in a) return b;
  }
  if (one.length === 1) return { ids: [one[0]!.id] };
  // a name that was heard wrong is still close to the right one, so the nearest are offered instead of nothing
  const of = one.length ? one : nearest(name, s.things);
  return of.length ? { is: 'which', name: bareName(l), of, again: again('…'), ...(one.length ? {} : { unsure: true as const }) } : { is: 'none', name: bareName(l), again: again('…') };
}
const first = (f: Found, then: (id: string) => Heard): Heard => ('ids' in f ? then(f.ids[0]!) : f);
/** “Can you draw a boat?”: the mark belongs to the question, not to the boat. */
const named = (d: Do): Do => (d.do === 'draw' || d.do === 'part' ? { ...d, text: d.text.replace(/[.?!]+$/, '') } : d);
const done = (d: Do): Heard => ({ is: 'do', all: [named(d)] });

/** A name with a text right behind it: where the one ends is where the name fits best. */
function nameThenText(l: Line, s: Scene): [Line, Line] {
  const sign = l.read.findIndex((w, i) => i > 0 && ['saying', 'says', 'reading'].includes(w));
  if (sign > 0) { const from = ['that', 'which'].includes(l.read[sign - 1]!) ? sign - 1 : sign; return [cut(l, 0, from), cut(l, sign + 1)]; }
  const pause = l.said.findIndex((w, i) => /[,:;.–—]$/.test(w) && i < l.said.length - 1);
  if (pause >= 0 && 'ids' in things(cut(l, 0, pause + 1), s, String)) return [cut(l, 0, pause + 1), cut(l, pause + 1)];
  if (IT.test(l.read[0] ?? '')) { const n = l.read[1] === 'one' ? 2 : 1; return [cut(l, 0, n), cut(l, l.read[n] === 'that' ? n + 1 : n)]; }
  let best = 0, at = l.read.length;
  for (let n = 1; n <= Math.min(7, l.read.length); n++) {
    if (['the', 'a', 'and', 'idea', 'that', 'it'].includes(l.read[n - 1]!) && l.read[n - 1] !== 'idea') continue;
    const is = Math.max(0, ...s.things.map((t) => likeness(l.read.slice(0, n).join(' '), t)));
    if (is > best + 0.001 || (is === best && l.read[n - 1] === 'idea')) { best = is; at = n; }
  }
  if (best < 0.74) return [l, { said: [], read: [] }];
  return [cut(l, 0, at), cut(l, ['that', 'to'].includes(l.read[at] ?? '') ? at + 1 : at)];
}

const signOf = (t: string): Sign | null => ({ x: 'cross', ex: 'cross', check: 'tick', 'check mark': 'tick', checkmark: 'tick', underline: 'line under', box: 'square', rectangle: 'square', ring: 'circle' } as Record<string, Sign>)[t] ?? SIGNS.find((s) => s === t) ?? null;
const VERBS = 'press|click|call|ask|tell|rename|colour|color|copy|duplicate|enlarge|shrink|type|circle|connect|link|tie|draw|cross|underline|keep|drop|delete|remove|throw|move|put|add|make|create|write|leave|stick|go|open|show|zoom|undo|select|pick|mark|encircle';
const NUMBERS = ['one', 'two', 'three', 'four'], ORDER = ['first', 'second', 'third', 'fourth'];
/** An answer to “which one?”: by its place in the row, or by a name that tells them apart. */
export function choiceOf(text: string, of: Named[]): string | null {
  const t = plainWords(text).join(' ');
  const n = [...NUMBERS.keys()].find((i) => new RegExp(`^(?:the |number )?(?:${NUMBERS[i]}|${ORDER[i]}|${i + 1})(?: one)?$`).test(t)) ?? (/^the last(?: one)?$/.test(t) ? of.length - 1 : undefined);
  if (n !== undefined) return of[n]?.id ?? null;
  const by = namedBy(t, of);
  return by.length === 1 ? by[0]!.id : null;
}

const newPart = (kind: string, text?: Line): Heard => (text?.read.length ? done({ do: 'part', kind, text: titleOf(text) }) : { is: 'more', ask: 'A new part? What should it be called?', again: 'make a part called …' });
/** Going on from what was done last: another one, that one too, no I meant this one, bigger. */
function onward(whole: Line, l: Line, s: Scene): Heard | null {
  // after “draw a boat, make it bigger” another one is another boat, and “again” is bigger once more
  const t = reads(l), before = s.made && s.before && ['size', 'move'].includes(s.before.do) && /another|one more(?! time)/.test(t) ? s.made : s.before, nameOf = (id: string) => s.things.find((x) => x.id === id)?.name ?? '';
  const last = s.last.filter((id) => s.things.find((x) => x.id === id)?.sort === 'mark');
  let p = parts(l, /^(?:make|draw|get|let|i want|scale)(?: me)? (.+?) (?:a (?:bit|little|lot) |much |way |even )?(bigger|larger|smaller|tinier|twice as big|half as big)$/) ?? parts(l, /^(?:enlarge|grow|blow up)() (.+)$/)?.reverse() ?? parts(l, /^(?:shrink)() (.+)$/)?.reverse() ?? null;
  const to = /small|tin|half|shrink/.test(t) ? 'smaller' as const : 'bigger' as const;
  if (p) {
    const f = things(p[0]!, IT.test(reads(p[0]!)) && last.length ? { ...s, picked: [], last } : s, (n) => `make ${n} ${to}`);
    if (!('ids' in f)) return f;
    return s.things.find((x) => x.id === f.ids[0])?.sort === 'mark' ? done({ do: 'size', on: f.ids[0]!, to }) : { is: 'cannot', why: 'Only what is drawn can get bigger or smaller.', instead: to === 'bigger' ? 'zoom in' : 'zoom out' };
  }
  if (last.length && /^(?:(?:a (?:bit|little|lot)|much|even|still) )?(?:bigger|larger|smaller|tinier)$/.test(t)) return done({ do: 'size', on: last[0]!, to });
  if (ANOTHER.test(t)) {
    if (!before) return s.kinds && /another|more/.test(t) ? newPart('') : { is: 'unknown' };
    if (REPEATS.has(before.do)) return done(before);
    if (before.do === 'part') return { is: 'more', ask: 'What should the next one be called?', again: 'make a part called …' };
    if (before.do === 'idea') return { is: 'more', ask: 'What is the next idea?', again: 'new idea …' };
    if (before.do === 'card') return { is: 'more', ask: 'What is the next card about?', again: 'make a card saying …' };
    const again = phraseOf(before, nameOf);
    return again ? { is: 'more', ask: before.do === 'tie' ? `Connect “${nameOf(before.a)}” with which other one?` : 'On which other one?', again } : { is: 'unknown' };
  }
  if (!before) return null;
  p = parts(l, /^(?:no )?(?:i (?:meant|mean|said)|not (?:that|this)(?: one)? but|sorry) (.+)$/);
  if (p) { const f = things(p[0]!, s, (n) => `i meant ${n}`), d = 'ids' in f ? withOn(before, f.ids) : null; return d ? { is: 'do', all: [{ do: 'undo' }, d] } : 'is' in f && f.is === 'which' ? f : null; }
  p = parts(whole, /^(?:and |also |now )*(?:the same (?:on|for|with|to)|do the same (?:on|for|with|to)|same (?:on|for|with)|what about|how about) (.+)$/) ?? parts(l, /^(.+) (?:too|as well|also)$/) ?? parts(whole, /^(?:and|also|and also|and now|now also) (.+)$/);
  if (p) { const f = things(closed(p[0]!), s, String), d = 'ids' in f && !IT.test(reads(p[0]!)) ? withOn(before, f.ids) : null; if (d) return done(d); }
  return null;
}

function one(whole: Line, all: Scene): Heard {
  const full = bare(whole), l = closed(full), t = reads(l), s = noMarks(all);
  if (!t) return { is: 'unknown' };
  const more = onward(whole, l, all);
  if (more) return more;
  if (/^(?:(?:yes|yeah|yep|yup|ok|okay|sure) )*(?:yes|yeah|yep|yup|ok|okay|sure|do it|go ahead|go for it|correct|exactly|of course|please do|thats right|thats it|yes please)$/.test(t)) return done({ do: 'yes' });
  if (/^yes,? (?:delete|drop|remove|throw|send|press|run)(?: (?:it|that|them))?(?: away)?$/.test(t)) return done({ do: 'yes', sure: true });
  if (/^(?:no|nope|no thanks|no thank you|neither|none|none of them|dont|dont do it|cancel|forget it|dismiss|close it|never mind|nevermind|leave it|stop that)$/.test(t)) return done({ do: 'no' });
  if (/^(?:undo|undo (?:it|that|this)|take (?:it|that) back|no undo(?: that)?|not that|no not that|go back one step|oops)$/.test(t)) return done({ do: 'undo' });
  if (/^(?:stop|stop listening|be quiet|go to sleep|microphone off|turn off the microphone|turn the microphone off)$/.test(t)) return done({ do: 'off' });
  if (asksClear(reads(whole))) return done({ do: 'clear' });
  if (/^(?:help|what can i say|what can i ask|what can you do)$/.test(t)) return done({ do: 'help' });
  if (/^(?:send|send it|send that|send this|send the message)$/.test(t)) return done({ do: 'send' });
  if (/^(?:zoom in|closer|bigger)$/.test(t)) return done({ do: 'zoom', to: 'in' });
  if (/^(?:zoom out|further away|smaller)$/.test(t)) return done({ do: 'zoom', to: 'out' });
  if (/^(?:show (?:me )?(?:everything|all|all of it|the whole board)|zoom to fit|fit everything)$/.test(t)) return done({ do: 'zoom', to: 'all' });

  const set = s.settings && wantsSet(t, s.settings);
  if (set) {
    const { what, to } = set, names = what.options.map((o) => o.name);
    if (to && what.byHand?.includes(to)) return { is: 'cannot', why: `“${what.name}” keeps your work safe, so a voice alone doesn’t do that. Please do it yourself in Settings.`, instead: 'go to settings' };
    return to ? done({ do: 'set', what: what.id, to }) : { is: 'more', ask: `“${what.name}”: ${names.slice(0, -1).join(', ')} or ${names.at(-1)}?`, again: `set ${what.name} to …` };
  }

  const press = asksPress(l.said, t, s.buttons); if (press) return press;

  // texts: all that follows belongs to them
  let p = parts(full, /^(?:type|write down|dictate|queue(?: up)?|prompt|(?:add|put)(?: this)? (?:to|in|into) (?:the|my) (?:prompt|queue)|(?:to|for|in) (?:the|my) prompt)(?: (?:that|this))?(?: (.+))?$/);
  if (p) return p[0]!.read.length ? done({ do: 'type', text: wordsOf(p[0]!) }) : { is: 'more', ask: 'What should your prompt say?', again: 'type …' };
  p = parts(full, /^(?:(?:make|add|create|write|start|put up)(?: me)?(?: a| an| another)?(?: new)?|new) (?:card|task|ticket)(?: (?:for|about|to|that says|which says|saying|called|named|that))?(?: (.+))?$/);
  if (p) return p[0]!.read.length ? done({ do: 'card', text: titleOf(p[0]!) }) : { is: 'more', ask: 'What is the card about?', again: 'make a card saying …' };
  p = parts(full, /^(?:(?:make|add|create|leave|write|put|stick|place|attach)(?: me)?(?: a| an| another)?(?: new)?(?: sticky)? )?note (?:on|to|at|for|under|by|onto|with)(?: (.+))?$/);
  if (p) {
    if (!p[0]!.read.length) return { is: 'more', ask: 'On which one?', again: 'put a note on …' };
    const [name, text] = nameThenText(p[0]!, s);
    return first(things(name, s, (n) => `put a note on ${n}${text.said.length ? ` saying ${text.said.join(' ')}` : ''}`), (on) => (text.read.length ? done({ do: 'note', on, text: wordsOf(text) }) : { is: 'more', ask: 'What should the note say?', again: `put a note on ${name.said.join(' ').replace(/[.,:;!?]+$/, '')} saying …` }));
  }
  p = parts(full, /^(?:make|add|create|leave|write|put|stick)(?: me)?(?: a| an| another)?(?: new)?(?: sticky)? note(?: (?:saying|that says|which says|that)(?: (.+))?)?$/);
  if (p) {
    const on = s.picked[0];
    if (!p[0]!.read.length) return on ? { is: 'more', ask: 'What should the note say?', again: 'put a note on it saying …' } : { is: 'more', ask: 'On which one?', again: 'put a note on …' };
    return on ? done({ do: 'note', on, text: wordsOf(p[0]!) }) : { is: 'more', ask: 'On which one?', again: `put a note on … saying ${p[0]!.said.join(' ')}` };
  }
  p = parts(full, /^(?:(?:(?:i have|ive got|i got|heres|here is|add|make|create|put up|write down|throw in)(?: a| an| another| my)?(?: new)?|new|another) idea)(?: (?:for|about|that says|saying|called|named|that|where|to))?(?: (.+))?$/) ?? parts(full, /^what if (.+)$/);
  if (p) return p[0]!.read.length ? done({ do: 'idea', text: /^what if /.test(reads(full)) ? titleOf(full) : titleOf(p[0]!) }) : { is: 'more', ask: 'What is the idea?', again: 'new idea …' };
  const ofTeam = s.staff && teamOrder(reads(full), wordsOf(full), s.staff);
  if (ofTeam) return done(ofTeam);
  p = parts(full, /^(?:put|add|throw|write) (.+) (?:on|to|onto) the (?:board|wall|ideas board)$/);
  if (p) return done({ do: 'idea', text: titleOf(p[0]!) });

  const KIND = 'part|component|thing|screen|page|character|place|location|island|level|system|mechanic|action|quest|story|item|element|piece|block|object|box', ADD = '(?:(?:make|add|create|put|start|insert|give)(?: me| us)?(?: in| here)?(?: a| an| another| one more| some)?(?: new| extra| additional| second| another)*|new|another|one more|an extra)';
  p = s.kinds ? parts(full, new RegExp(`^${ADD} (${KIND})(?: (?:on|to|in) (?:the|my|this) (?:map|board|screen|project))?(?: (?:for|about|called|named|that says|saying|with the name))?(?: (.+))?$`)) : null;
  if (p) {
    const said = reads(p[0]!), kind = s.kinds!.map((k) => ({ k, is: likeness(said, k) })).sort((a, b) => b.is - a.is)[0], text = /^(?:please|here|thanks|now|for me)$/.test(reads(p[1]!)) ? undefined : p[1]!;
    return newPart(kind && kind.is > 0.88 ? kind.k.id : '', text);
  }
  if (s.kinds && /^(?:add|make|create|insert|put)(?: me)?(?: in)? (?:something|one|a new one|something new|something extra|an extra one)(?: here)?$/.test(t)) return newPart('');

  // what is drawn
  p = parts(l, /^(?:(?:circle|encircle|ring|circuit|circled|circles|surround)|(?:draw|put|make)(?: a| the)? (?:circle|ring) (?:around|round|on|over)|mark)(?: around)? (.+)$/);
  if (p) { const f = things(p[0]!, s, (n) => `circle ${n}`); return 'ids' in f ? done({ do: 'ring', on: f.ids }) : f; }
  p = parts(l, /^(?:draw|put|make)(?: a| an)? (?:line|arrow|connection) (?:from|between) (.+?) (?:to|and|towards) (.+)$/) ?? parts(l, /^(?:connect|connects|link|tie|join) (.+?) (?:to|with|and) (.+)$/);
  if (p) {
    // a name can hold the word that stands between the two
    const row = parts(l, /^(?:\S+(?: an?)?(?: (?:line|arrow|connection) (?:from|between))?) (.+)$/)![0]!, at = row.read.flatMap((w, i) => (['to', 'with', 'and', 'towards'].includes(w) && i && i < row.read.length - 1 ? [i] : []));
    let why: Heard | null = null;
    for (const i of at) {
      const [x, y] = [cut(row, 0, i), cut(row, i + 1)], a = things(x, all, (n) => `connect ${n} with ${y.said.join(' ')}`), b = things(y, 'ids' in a ? { ...all, things: all.things.filter((t) => !a.ids.includes(t.id)) } : all, (n) => `connect ${x.said.join(' ')} with ${n}`);
      if ('ids' in a && 'ids' in b && a.ids[0] !== b.ids[0]) return done({ do: 'tie', a: a.ids[0]!, b: b.ids[0]! });
      // “connect it to the boat”, and it is the only boat
      const same = 'ids' in a && 'is' in b ? things(y, all, String) : null;
      if (same && 'ids' in same && 'ids' in a && same.ids[0] === a.ids[0]) return { is: 'more', ask: `There is only one ${reads(y).replace(PLACE, '').replace(/^(?:the|that|this|my) /, '')}. Connect it with what else?`, again: `connect ${x.said.join(' ')} with …` };
      const no = 'is' in a ? a : 'is' in b ? b : null;
      if (no && (!why || no.is === 'which')) why = no;
    }
    return why ?? { is: 'unknown' };
  }
  p = s.kinds ? parts(l, /^(.+?) (?:uses|needs|depends on|leans on) (.+)$/) : null;
  if (p) { const [a, b] = p.map((x) => things(x, s, String)); if (a && b && 'ids' in a && 'ids' in b && a.ids[0] !== b.ids[0]) return done({ do: 'uses', a: a.ids[0]!, b: b.ids[0]! }); }
  p = parts(l, /^(?:connect|link|tie|join) (.+?)(?: together| to each other)?$/);
  if (p) { const f = things(p[0]!, all, (n) => `connect ${n}`); return 'ids' in f ? (f.ids.length > 1 ? done({ do: 'tie', a: f.ids[0]!, b: f.ids[1]! }) : { is: 'more', ask: 'With which one?', again: `${l.said.join(' ').replace(/[.,!?]+$/, '')} with …` }) : f; }
  p = parts(l, /^(?:cross(?: out)?|strike(?: out)?|strike through) (.+?)(?: out)?$/);
  if (p) return first(things(p[0]!, s, (n) => `cross out ${n}`), (on) => done({ do: 'sign', sign: 'cross', on }));
  p = parts(l, /^underline (.+)$/);
  if (p) return first(things(p[0]!, s, (n) => `underline ${n}`), (on) => done({ do: 'sign', sign: 'line under', on }));
  p = parts(l, /^(?:draw|sketch|paint)(?: me)?(?: an?| the| some| another| one more)* (.+?) (?:next to|beside|besides|near|close to|by|above|below) (.+)$/);
  if (p) { const by = things(p[1]!, all, (n) => `draw ${p![0]!.said.join(' ')} next to ${n}`); return 'ids' in by ? done({ do: 'draw', text: wordsOf(p[0]!), by: by.ids[0]! }) : by; }
  p = parts(l, /^(?:draw|put|make|add|sketch|paint)(?: me)?(?: an?| the| some| another| one more)* (.+?) (?:on|under|at|over|onto|in) (.+)$/);
  if (p && /^(?:draw|sketch|paint)/.test(t) && PLACE.test(` on ${reads(p[1]!)}`) && !('ids' in things(p[1]!, s, String))) p = parts(cut(l, 0, l.read.length - p[1]!.read.length - 1), /^\S+()()$/);
  if (p) {
    const on = things(p[1]!, s, (n) => `draw a ${p![0]!.said.join(' ')} on ${n}`), sign = signOf(reads(p[0]!));
    if (sign && !('is' in on && on.is === 'none')) return first(on, (id) => done({ do: 'sign', sign, on: id }));
    if (/^(?:draw|sketch|paint)/.test(t) && 'ids' in on) return done({ do: 'draw', text: wordsOf(p[0]!), on: on.ids[0]! });
    if (sign && 'is' in on) return on;
  }
  p = parts(PLACE.test(t) ? cut(l, 0, l.read.length - PLACE.exec(t)![0].trim().split(' ').length) : l, /^(?:draw|sketch|paint)(?: me)?(?: an?| the| some| another| one more)*(?: (.+))?$/);
  if (p) {
    if (!p[0]!.read.length || IT.test(reads(p[0]!))) return { is: 'more', ask: 'What should I draw?', again: 'draw …' };
    const sign = signOf(reads(p[0]!).replace(/^(?:an?|the) /, '')), on = s.picked[0];
    return sign && on ? done({ do: 'sign', sign, on }) : sign ? { is: 'more', ask: 'On which one?', again: `draw a ${sign} on …` } : done({ do: 'draw', text: wordsOf(p[0]!), ...(on ? { on } : {}) });
  }

  // what happens to a thing
  p = parts(l, /^(?:keep|save|i like|i love) (.+)$/);
  if (p) return first(things(p[0]!, s, (n) => `keep ${n}`), (on) => done({ do: 'keep', on }));
  p = parts(l, /^(?:drop|delete|remove|erase|throw away|throw out|throw|get rid of) (.+?)(?: away| out)?$/);
  if (p) return first(things(p[0]!, all, (n) => `delete ${n}`), (on) => done({ do: 'drop', on }));
  p = s.kinds ? parts(l, /^(?:move|put|drag|place|bring|nest) (.+?) (?:inside|inside of|into|in) (.+)$/) : null;
  if (p) { const [x, y] = [p[0]!, p[1]!], a = things(x, s, (n) => `put ${n} inside ${y.said.join(' ')}`), b = things(y, s, (n) => `put ${x.said.join(' ')} inside ${n}`); if ('ids' in a) return first(b, (to) => (to === a.ids[0] ? { is: 'unknown' } : done({ do: 'into', on: a.ids[0]!, to }))); }
  p = parts(l, /^(?:move|put|drag|place|bring) (.+?) (?:a (?:bit|little) )?(?:to the )?(left|right|up|down|higher|lower)(?: side)?$/);
  if (p) { const way = ({ higher: 'up', lower: 'down' } as Record<string, Way>)[reads(p[1]!)] ?? reads(p[1]!) as Way; return first(things(p[0]!, all, (n) => `move ${n} ${way}`), (on) => done({ do: 'move', on, to: { way } })); }
  p = parts(l, /^(?:move|put|drag|place|bring) (.+?) (?:next to|beside|besides|near|close to|by|to) (.+)$/);
  if (p) { const [x, y] = [p[0]!, p[1]!]; return first(things(x, all, (n) => `move ${n} next to ${y.said.join(' ')}`), (on) => first(things(y, { ...all, things: all.things.filter((t) => t.id !== on) }, (n) => `move ${x.said.join(' ')} next to ${n}`), (by) => (on === by ? { is: 'unknown' } : done({ do: 'move', on, to: { by } })))); }
  p = parts(l, /^(?:think along|think along (?:on|about|with)|think about|think on|work out|go wild (?:on|with)) ?(.*)$/);
  if (p) { const f: Found = p[0]!.read.length ? things(p[0]!, s, (n) => `think about ${n}`) : things(lineOf('it'), s, (n) => `think about ${n}`); return 'ids' in f ? done({ do: 'think', on: f.ids.slice(0, 1) }) : f; }

  p = parts(l, /^(?:i(?:ll| will| want to)? (?:do|make|build) (.+?) (?:myself|on my own)|(.+?) is mine)$/);
  if (p) { const f = things(p[0]!.read.length ? p[0]! : p[1]!, s, String); if ('ids' in f) return done({ do: 'mine', on: f.ids[0]! }); }
  if (/^(?:look over (?:it|the map|everything)|let the (?:maker|creator) look(?: at (?:it|the map|everything))?|what do you see(?: here)?)$/.test(t)) return done({ do: 'look' });
  if (/^(?:go |step |move )?(?:back up|up(?: a| one)? (?:layer|level)|back out|outside|out of here|back out of here)$/.test(t)) return done({ do: 'leave' });

  // an agent by its role
  p = parts(full, /^(?:ask|call|call in|bring in|get|summon|invite|tell|let) (?:the |our |my )?(.+)$/);
  const lead = p ? p[0]! : /^(?:the |our )/.test(reads(full)) ? cut(full, 1) : full;
  for (let n = 1, long = longest(s.roles); n <= Math.min(long, lead.read.length); n++) {
    const role = calledBy(lead, n, s.roles);
    if (!role || role.is < (p ? 0.8 : 0.88) || Array.from({ length: Math.min(long, lead.read.length) - n }, (_, i) => calledBy(lead, n + 1 + i, s.roles)?.is ?? 0).some((is) => is > role.is)) continue;
    let rest = cut(lead, n);
    // without a word like “ask” it only is a call when something is asked: a comma, or a verb right behind the name
    if (!p && !/[,.!:?]$/.test(lead.said[n - 1]!) && !/^(?:please|can|could|would|will|what|how|give|help|think|make|write|look|tell|show|come|say|do|try|check|react|join|find|draw|create|is|are|why|which|where)\b/.test(reads(rest))) continue;
    rest = bare(rest);
    if (['to', 'for', 'about', 'if', 'in'].includes(rest.read[0] ?? '')) rest = cut(rest, 1);
    if (!rest.read.length) return { is: 'more', ask: `What should the ${role.r.name.toLowerCase()} do?`, again: `ask the ${role.r.name} to …` };
    // a thing on the screen that the words name is what it is about
    const on = s.picked.length ? s.picked : [...new Set(['on', 'about', 'for', 'of', 'at', 'with'].flatMap((w) => { const i = rest.read.lastIndexOf(w); if (i < 0) return []; const f = things(cut(rest, i + 1), s, String); return 'ids' in f ? f.ids : []; }))];
    return done({ do: 'call', role: role.r.id, text: wordsOf(rest), on });
  }

  const button = namesButton([reads(whole), t], s); if (button) return button;

  // going somewhere comes last: “open” and “show” can start many things
  p = parts(l, /^(?:go|step|look) (?:inside|into|in)(?: of)? (.+)$/);
  if (p) { const f = things(p[0]!, s, (n) => `go inside ${n}`); if ('ids' in f) return done({ do: 'enter', on: f.ids[0]! }); }
  p = parts(l, /^(?:go(?: back)? to|open(?: up)?|show(?: me)?|take me to|bring me to|switch to|back to|where is|where are)(?: the| my)? (.+)$/);
  if (p) {
    // “the session about the lantern”, “the project House Twin”
    const sort = /^(session|talk|chat|project)(?: (?:about|called|named|with|of|for|on))?(?: the)? (.+)$/.exec(reads(p[0]!)), of = sort ? s.places.filter((x) => x.id.startsWith(sort[1] === 'project' ? 'in ' : 'session ')) : s.places;
    const name = sort ? sort[2]! : reads(p[0]!), whole = of.filter((x) => plainWords(x.name).join(' ') === name), to = whole.length === 1 ? whole : namedBy(name, of);
    if (to.length === 1) return done({ do: 'go', to: to[0]!.id });
    if (to.length) return { is: 'which', name: p[0]!.said.join(' '), of: to, again: 'go to …' };
    const opens = /^open/.test(t), f = things(p[0]!, s, (n) => `${opens ? 'open' : 'show'} ${n}`);
    return !('ids' in f) ? f : opens ? done({ do: 'open', on: f.ids[0]! }) : done({ do: 'pick', on: f.ids });
  }
  p = parts(l, /^(?:select|pick|take|choose|this is about) (.+)$/);
  if (p) { const f = things(p[0]!, s, (n) => `select ${n}`); return 'ids' in f ? done({ do: 'pick', on: f.ids }) : f; }
  // the first words of a sentence can get lost: the bare name of a page still means that page
  const flat = (x: string) => plainWords(x).join(''), page = s.places.filter((x) => [x.name, ...(x.also ?? [])].some((n) => flat(n) === flat(t)));
  if (page.length === 1) return done({ do: 'go', to: page[0]!.id });
  const no = cannot(t);
  if (no) return { is: 'cannot', ...no };
  // “add a lighthouse”: nothing here is called that, so it most likely is something new
  p = parts(l, /^(?:add|make|create|insert)(?: me| us)?(?: in)?(?: an?| another| one more| some| the)?(?: new| extra)* (.+)$/);
  if (p && p[0]!.read.length < 6 && !IT.test(reads(p[0]!)) && !IT.test(p[0]!.read[0]!)) return { is: 'guess', all: [s.kinds ? named({ do: 'part', kind: '', text: titleOf(p[0]!) }) : { do: 'idea', text: titleOf(p[0]!) }] };
  const about = mentioned(l, s);
  return { is: 'unknown', ...(about ? { about } : {}) };
}
/** The one thing here that a sentence names somewhere, when nobody can tell what should happen with it. */
function mentioned(l: Line, s: Scene): string | null {
  const all = s.things.filter((x) => x.sort !== 'mark').map((x) => { const n = plainWords(x.name).length; return { x, is: Math.max(0, ...l.read.map((_, i) => likeness(l.read.slice(i, i + n).join(' '), { ...x, also: [] }))) }; }).sort((a, b) => b.is - a.is);
  return all[0] && all[0].is > 0.9 && (all[1]?.is ?? 0) < all[0].is - 0.05 ? all[0].x.id : null;
}

/** What the first words are often heard as. Only tried when a sentence means nothing as it was heard, and only kept when all of it then falls into place. */
const MISHEARD: [RegExp, string][] = [
  [/^(?:that|said|sat|sit|sets) (?=.+ to )/, 'set '], [/^(?:bess|pres|dress|breast|bless|presses|pressed|guess|breath) /, 'press '],
  [/^(?:and |can |in )?you (?:got|had|at|ad|get) (?=an? )/, 'add '],
  [/^(?:and|an|on|i|under) (?:do|due) (?:that|it|this)$/, 'undo that'], [/^(?:and|an|under|un) ?do$/, 'undo'],
  [/^(?:so call|so i ?ll call|so cool|sir call|circuit|cycle|circles|circled|sirkel|a circle|second|sicker|surgical)\b/, 'circle'], [/^(?:raw|throw|threw|broad|drew|draws|grow|drawer|dro|drop|drawn|john|jaw) (?=an? |the )/, 'draw '],
  [/^(?:underlying|underlined|under line|under lying|underlines)\b/, 'underline'], [/^(?:asked|asks|ass|us|ox)\b/, 'ask'],
  [/^(?:but|for|with|what|pull|push|would|foot|could|put) (?:an?|the|in) (?:note|not|know|nod|nob|knot|north|notes)\b/, 'put a note'], [/^(?:but|for|with|what|pull|push|would|foot|could) an? (question|star|heart|tick|cross)\b/, 'put a $1'], [/^put a (?:not|know|nod|nob|knot|north|notes)\b/, 'put a note'],
  [/^(?:and|add|at|had) (?:an?|the|in) (?:card|cart|guard|car|cord|court)\b/, 'add a card'], [/^(?:make|made|may|create|creates?|great) (?:an?|the)( new)? (?:cart|guard|cord|court|card)\b/, 'make a card'],
  [/^(?:make|made|may|create|creates?|great|add|and)(?: an?| the)?(?: new)? (?:park|port|pot|heart|bark|parts|pard) (called|named)\b/, 'make a part $1'],
  [/^(?:i had|and|had|at) an idea\b/, 'new idea'], [/^(?:to leave|the leaves?|deleted|dilate|believe) the\b/, 'delete the'], [/^(?:plus|cost|crossed) out\b/, 'cross out'], [/^(?:and|add|at|had) (?:an?|the) (?:note|not|out|o|knot|more)\b/, 'add a note'], [/^(?:leaf|live|believe|leaves?) (?:an?|the) (?:note|not|knot)\b/, 'leave a note'],
  [/^(?:them|zoo|soon|some|zoomed|doom|room|zooms) out$/, 'zoom out'], [/^(?:them|zoo|soon|some|zoomed|doom|room|zooms) in$/, 'zoom in'], [/^(?:sure|joe|chill|so|show|shore) everything\b.*$/, 'show everything'],
  [/^(?:connects|connected|collect|correct|can act|nick|neck|connector) /, 'connect '], [/^(?:moved?|more|mold|mood|moves|most) (?=the )/, 'move '], [/^(?:pipe|hype|tape|typed|types|tight|time|kaipu) /, 'type '],
  [/^(?:across|crossed?|grow|gross|boss) out\b/, 'cross out'], [/^(?:keeps?|kept|key) (?=the )/, 'keep '], [/^(?:stopped|stop) (?:listen|listening|listing|this thing)$/, 'stop listening'],
];
function repaired(l: Line, s: Scene): Heard | null {
  // “and do that” is “undo that”, so what is only polite counts first and is left out after
  for (const own of [closed(l), closed(bare(l))]) for (const [r, to] of MISHEARD) {
    const m = r.exec(reads(own));
    if (!m) continue;
    const words = m[0].trim().split(' ').length, again = one(lineOf(`${to.replace(/\$(\d)/g, (_, n: string) => m[Number(n)] ?? '')} ${own.said.slice(words).join(' ')}`), s);
    if (again.is === 'do' || again.is === 'which' || again.is === 'more') return again;
  }
  return nearly(l, s);
}

const STARTS = VERBS.split('|').filter((v) => v.length > 3);
/** A first word that is no order but sounds like one: that is asked, never just done. A small word in front of a known order is only left out. */
function nearly(l: Line, s: Scene): Heard | null {
  if (/^(?:no|now|know|oh|and|an|so|on|or|in|a|the|but)$/.test(l.read[0] ?? '') && l.read.length > 1) { const h = one(cut(l, 1), s); if (['do', 'which', 'more'].includes(h.is)) return h; }
  const own = closed(bare(l)), first = own.read[0] ?? '';
  if (own.read.length < 2 || first.length < 3 || STARTS.includes(first)) return null;
  for (const v of nearest(first, STARTS.map((name) => ({ id: name, name })))) {
    const say = `${v.id} ${cut(own, 1).said.join(' ')}`.replace(/[.,!?]+$/, ''), h = one(lineOf(say), s);
    if (h.is === 'do' && !['part', 'idea', 'card', 'type', 'call', 'agent'].includes(h.all[0]!.do)) return { is: 'guess', all: h.all, say };
  }
  return null;
}

/** What the last thing, so “it” in the next sentence means that. */
export const aboutOf = (d: Do): string[] => (d.do === 'press' ? [] : 'on' in d && d.on ? (Array.isArray(d.on) ? d.on : [d.on]) : d.do === 'tie' ? [d.a, d.b] : []);

/** Nothing but a filler behind an order. */
const FILLER = /^(?:(?:yeah|yes|ok|okay|right|um|uh|uhm|so|thanks|thank you|please|you know|there you go|great|nice|perfect|good) ?)*$/;
const VERB = new RegExp(`^(?:${VERBS}|another)$`);
const bounds = (l: Line): Bound[] => boundsOf(l.said, l.read, (from) => VERB.test(bare(cut(l, from)).read[0] ?? ''));
/** The first step of a sentence, and what comes after it. */
export function firstStep(text: string): { step: string; rest?: string } {
  const l = lineOf(text), [b] = bounds(l);
  return b ? { step: cut(l, 0, b.to).said.join(' '), rest: cut(l, b.from).said.join(' ') } : { step: text };
}
/** “Draw a boat, then a tree” and “circle the map, then quiet roads”: the verb is only said once. */
function fuller(rest: string, s: Scene): string {
  const { step } = firstStep(rest), is = (t: string) => one(lineOf(t), s).is, first = plainWords(step);
  if (ANOTHER.test(first.join(' ')) || !['unknown', 'none'].includes(is(step))) return rest;
  if (s.made?.do === 'draw' && /^(?:an?|another)$/.test(first[0] ?? '') && first.length > 1 && first.length < 6) return `draw ${rest}`;
  return is(`and ${step}`) === 'do' ? `and ${rest}` : rest;
}
/** What it was that came to stand there, so “another one” is one of those. */
const madeBy = (d: Do, s: Scene) => (MAKES.has(d.do) && d.do !== 'tie' ? d : s.made);
/**
 * Reads what was said in one go. Every step of it is done in order: what can’t be read yet, because it is about something the step before it makes, is given back as `rest`.
 * A step that is a text takes all that follows. A step that means nothing is given back by itself, so the ones after it can still be done.
 */
export function understand(text: string, s: Scene): Heard {
  const l = lineOf(text), all = bounds(l), read = one(l, s);
  const isPart = read.is === 'do' && read.all[0]!.do === 'part';
  // “add a part and circle the map”: that is no name but the next step
  const whole: Heard = isPart && new RegExp(`^(?:and |then )+(?:${VERBS}) `).test(`${plainWords((read.all[0] as { text: string }).text).join(' ')} `) ? { is: 'unknown' } : read;
  if (whole.is === 'do' && ['type', 'card', 'note', 'idea', 'call', 'agent', 'part', 'press'].includes(whole.all[0]!.do) && !(isPart && all.some((b) => b.sure))) return whole;
  let missed: { step: string; why?: string; rest: string } | undefined;
  for (const { to, from, ends, sure } of all) {
    const own = cut(l, 0, to), was = one(own, s), a = was.is === 'unknown' ? repaired(own, s) ?? was : was, after = cut(l, from);
    if (ends && FILLER.test(reads(after))) return a.is === 'unknown' ? whole : a;
    if (a.is === 'which' || a.is === 'more' || a.is === 'guess') { if (whole.is === 'do') continue; return { ...a, rest: after.said.join(' ') }; }
    if (a.is !== 'do') { if (sure || a.is !== 'unknown') missed ??= { step: own.said.join(' '), rest: after.said.join(' '), ...(a.is === 'cannot' ? { why: a.why } : a.is === 'none' ? { why: `I see nothing here called “${a.name}”` } : {}) }; continue; }
    const d = a.all.at(-1)!, about = aboutOf(a.all[0]!), made = madeBy(d, s), then: Scene = { ...s, before: d, ...(made ? { made } : {}), ...(about.length ? { picked: [], last: about } : {}) };
    const rest = fuller(after.said.join(' '), then), b = a.all.some((x) => MAKES.has(x.do)) ? null : understand(rest, then);
    return b?.is === 'do' ? { is: 'do', all: [...a.all, ...b.all], ...(b.rest ? { rest: b.rest } : {}) } : { ...a, rest };
  }
  const again = whole.is === 'unknown' || whole.is === 'guess' ? repaired(l, s) ?? whole : whole;
  if (missed && ['unknown', 'none', 'cannot', 'which'].includes(again.is) && understand(missed.rest, s).is !== 'unknown') return { is: 'missed', ...missed };
  return again;
}
