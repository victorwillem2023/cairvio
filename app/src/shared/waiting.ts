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

/** Answers that lean on something this list doesn't show, such as a plan or finished work. */
const ON_SIGHT = ['yes', 'done', 'push'];
/** The same in the agent's own words, and what is hard to take back. */
const LOOK_FIRST = /\b(?:yes|ok(?:ay)?|go ahead|approve\w*|plans?|commit\w*|push\w*|merg\w+|delet\w+|remov\w+|drop\w*|eras\w+|wip\w+|overwrit\w+|reset\w*|releas\w+|publish\w*|deploy\w*|ship\w*|send\w*|pay\w*|buy\w*)\b/i;
const plain = (words: string[], choices: Choice[]) => !choices.some((c) => ON_SIGHT.includes(c.key)) && ![...words, ...choices.flatMap((c) => [c.label, c.hint ?? ''])].some((w) => LOOK_FIRST.test(w));
/** Whether the question says enough by itself. Nobody says yes here to a plan or to work they didn't see, and only a command stands here with everything it does. */
export function answerHere(q: Question): boolean {
  if (q.kind === 'reply') return plain([q.title], q.choices) && !(q.each ?? []).some((e) => !plain([e.text], e.choices));
  if (q.kind === 'pick') return plain([q.title], q.choices);
  if (q.kind === 'allow') return q.command === true;
  return ['clash', 'style', 'reach', 'tool'].includes(q.kind);
}
/** The question as it stands in the list: what is allowed for good is decided in the session. */
export const askedHere = (q: Question): Question => (q.kind === 'allow' ? { ...q, choices: q.choices.filter((c) => c.key !== 'always') } : q);
