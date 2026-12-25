import { randomUUID } from 'node:crypto';
import { FIND_KINDS, type Find, type FindKind, type Shown } from '../shared/finds';
import { besidePicture, LOOK } from './picture';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';

/** Takes loose ideas out of one picture. `from`: where it came from. `not`: what the person has already seen or doesn't want. */
export type Finder = (shown: Shown, from: string, not?: string[], signal?: AbortSignal) => Promise<Find[]>;

const MOST = 8;
const text = { type: 'string' } as const;
const FINDS = list({ kind: { type: 'string', enum: FIND_KINDS }, what: text, use: text }, ['kind', 'what', 'use']);

export const findsPrompt = (colours: string[], not: string[] = []) => `Someone shows a picture they like. Take out what makes it work, as loose ideas they can use in an app or a game of their own. ${LOOK}
Leave behind what belongs to somebody: people, characters, logos, names, words and the exact scene don't come along. When what makes it work is one of those, say what it does there ("someone small in a big place"), not who or what it is.
${colours.length ? `Measured in it, most of it first: ${colours.join(', ')}.\n` : ''}
Give 5 to ${MOST} points, the strongest first, each about something else and each useful by itself:
- "kind": "colours" for which colours stand together, "light" for where it comes from and what it does, "mood" for how it feels, "movement" for what seems to move and how, "made" for how it is drawn, built or put together, "idea" for the thought or the joke behind it. At most 2 of one kind, only 1 of "colours", and at least 1 "idea".
- "what": what it is, 2 to 6 everyday words, like "Warm windows in the rain".
- "use": what it could do in something of their own, one sentence of at most 14 words.
It is one still picture. Say only what one can see in it, also for "movement", and nothing about sound or what came before or after.
${not.length ? `They have seen these already, or don't want them. Give others.\n${DATA}\n${fence('not', not.map((n) => `- ${n}`).join('\n'))}` : ''}`;

/** What an agent answered, as finds. The colours are the measured ones: an agent only guesses at them. */
export function toFinds(out: unknown, colours: string[], from: string, not: string[] = []): Find[] {
  const same = (s: string) => s.toLowerCase(), had = new Set(not.map(same)), of = new Map<FindKind, number>();
  const finds = rows(out).flatMap((r): Find[] => {
    const kind = FIND_KINDS.find((k) => k === r.kind), what = words(r.what, 60), use = words(r.use, 160);
    if (!kind || !what || had.has(same(what)) || (of.get(kind) ?? 0) >= (kind === 'colours' ? 1 : 2)) return [];
    had.add(same(what)); of.set(kind, (of.get(kind) ?? 0) + 1);
    return [{ id: `find-${randomUUID().slice(0, 8)}`, kind, what, use, ...(kind === 'colours' && colours.length ? { colours } : {}), from: words(from, 300) }];
  }).slice(0, MOST);
  if (!finds.length) throw Error(not.length ? 'There was nothing new in it.' : 'Claude found nothing in this picture. Try another one.');
  return finds;
}

export const finder = (query: OneShot, env?: Record<string, string | undefined>): Finder => (shown, from, not = [], signal) => {
  const known = not.map((n) => words(n, 60)).filter(Boolean).slice(-40);
  return besidePicture(shown.jpg, async (at) => toFinds(await readOnce(query, at, findsPrompt(shown.colours, known), FINDS, { model: 'sonnet', maxTurns: 6, tools: ['Read'], ...(env ? { env } : {}) }, 2, signal), shown.colours, from, known));
};

/** For the practice window. It doesn't look at the picture, and says so; only the colours are really from it. */
export const practiceFinds = (): Finder => async (shown, from, not = []) => {
  await new Promise((r) => setTimeout(r, 900));
  const say = 'Practice: a real Claude looks at your picture.';
  return toFinds({ points: [
    { kind: 'colours', what: 'The colours of your picture', use: 'Measured in your picture, also in practice.' },
    { kind: 'light', what: 'An example of light', use: say }, { kind: 'mood', what: 'An example of a mood', use: say },
    { kind: 'made', what: 'An example of how it’s made', use: say }, { kind: 'idea', what: 'An example of an idea', use: say },
  ] }, shown.colours, from, not);
};
