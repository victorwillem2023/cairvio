import type { Card, CardKey, Choice, OpenQuestion, Question, SessionInfo } from './types';

type Of = Pick<SessionInfo, 'id' | 'project' | 'card' | 'waiting'>;
const keyOf = (c: Card): CardKey => c.key ?? c.number;
const over = (c: Card) => c.column?.toLowerCase() === 'done';

/** The titles of the work that can't go on before this session is done: the session that waits for it, and every card that needs its card, also by way of another card. */
export function heldUp(s: Of, sessions: Pick<SessionInfo, 'id' | 'title' | 'closed'>[], cards: Card[]): string[] {
  const waits = sessions.find((x) => x.id === s.waiting && !x.closed);
  const own = s.card === undefined ? undefined : cards.find((c) => c.number === s.card && (!c.part || c.part.path === s.project));
  const found = new Set<CardKey>(own ? [keyOf(own)] : []);
  for (let before = -1; before !== found.size;) { before = found.size; for (const c of cards) if (!over(c) && c.needs?.some((n) => found.has(n))) found.add(keyOf(c)); }
  return [...(waits ? [waits.title] : []), ...cards.filter((c) => c !== own && found.has(keyOf(c))).map((c) => c.title)];
}

/** What holds up the most work first, and of those the one that waits the longest. */
export const mostFirst = <T extends { holds: string[]; since: number }>(all: T[]): T[] => [...all].sort((a, b) => b.holds.length - a.holds.length || a.since - b.since);

/** Keeps what the person looks at in its place: what is answered goes, and what is new comes at the end. */
export function keepOrder(before: OpenQuestion[], now: OpenQuestion[]): OpenQuestion[] {
  const at = (q: OpenQuestion) => { const i = before.findIndex((b) => b.id === q.id); return i < 0 ? before.length : i; };
  return [...now].sort((a, b) => at(a) - at(b));
}

/** What an answer belongs to. Two sessions can both have a question 3. */
export const markOf = (q: OpenQuestion): string => `${q.id} ${q.question?.id ?? ''}`;
/** What is left after these were answered, until the next look says so itself. */
export const unanswered = (all: OpenQuestion[], sent: string[]): OpenQuestion[] => all.filter((q) => !q.question || !sent.includes(markOf(q)));

/** Only a question of this shape can be answered from the list: which of these, in one sentence that asks one thing. Every other one is opened first, whatever its words or its language: a list of words that need a look is never whole. */
const WHICH = /^(?:which|welke?) (?:(?!(?:gets?|got|goes|go|to|is|are|be|must|has|have|shall|should|may|can|will|would|i|we|do|does|zal|mag|moet|kan|gaat|wordt|worden|ik|wij|te|is|zijn)\b)[\p{L}\d'’-]+ ?){1,2}(?:(?<= )(?:do you (?:want|like|prefer)|would you like|(?:fits|looks|works) best|wil je|vind je (?:mooi|mooier|beter|het mooist)|past het best)(?: (?:for|on|in|at|as|voor|op|als|bij) [\p{L}\d'’ -]{1,40})?)?\?$/iu;
/** It says or asks something beside that. */
const MORE = /[.!](?:\s|$)|[,;:()–—]|\s[-&+/]\s|\b(?:and|then|also|en|dan|ook)\b/i;
/** A button that is a yes or a no, or does what is hard to take back. It comes on top of the shape. */
const NO_THING = /^\W*(?:y(?:es|ep|eah)?|no(?:pe)?|not|don['’]?t|ok(?:ay|é|e)?|sure|fine|go|do|ja|nee|niet|prima|goed|akkoord|doe|klopt|oui|non|si|sí|nein)\b|\b(?:approve\w*|plans?|commit\w*|push\w*|merg\w+|delet\w+|remov\w+|drop\w*|eras\w+|wip\w+|overwrit\w+|reset\w*|releas\w+|publish\w*|deploy\w*|ship\w*|live|online|send\w*|pay\w*|paid|buy\w*|verwijder\w*|wis\w*|overschrijv\w*|publice\w*|verstuur\w*|stuur\w*|betaal\w*|betalen|koop\w*|kopen)\b/i;
const between = (title: string, choices: Choice[]) => WHICH.test(title.trim()) && !NO_THING.test(title) && !MORE.test(title.trim().slice(0, -1)) && choices.length > 1
  && new Set(choices.map((c) => c.key)).size === choices.length && !choices.some((c) => [c.key, c.label, c.hint ?? ''].some((w) => NO_THING.test(w)));
/** Whether it is a choice between things and the list shows all of it. A yes or a no is never given here, also not to a command: what it is about stands in the session. */
export function answerHere(q: Question): boolean {
  if (q.kind === 'reply') return q.whole === true && !q.each && between(q.title, q.choices);
  // its list shows only the question, so one that leans on the talk above it says too little
  if (q.kind === 'pick') return !/^\s*(?:which|welke?) (?:one|ones|of these|way|van deze)?\s*\?/i.test(q.title) && between(q.title, q.choices);
  // Cairvio's own questions, as long as nothing falls behind "and 2 more"
  return (q.kind === 'clash' && q.files.length <= 3) || (q.kind === 'style' && q.values.length <= 8);
}
